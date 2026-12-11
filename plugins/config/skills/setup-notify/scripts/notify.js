#!/usr/bin/env node
// Claude Code のフック（Stop・StopFailure・Notification）から呼び、PC に通知を出す。
// 送り先（環境変数 NTFY_TOPIC_URL か ~/.claude/notify/ntfy-url）があれば、ntfy でスマホにも送る。
// 標準出力には何も書かない。フックの標準出力は、Claude Code が指示として読むことがあるため。
// 仕様: https://code.claude.com/docs/ja/hooks
// 通知を止める: ~/.claude/notify/config.json の {"off": ["done", "error", "input"]} か、
// 環境変数 CLAUDE_NOTIFY_OFF（all、または done,error,input をカンマ区切り）。

'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NOTIFY_DIR = path.join(os.homedir(), '.claude', 'notify');
// フックの timeout（15 秒）より先に打ち切り、理由を返せるようにする
const DESKTOP_TIMEOUT_MS = 10000;
const NTFY_TIMEOUT_MS = 5000;

// 通知の文はスマホ（外部）にも送るため、決まった文だけで組み立てる。入力の message や会話の内容は使わない
function buildMessage(input) {
  switch (input.hook_event_name) {
    case 'Stop': {
      const running = Array.isArray(input.background_tasks) ? input.background_tasks.filter(Boolean).length : 0;
      const suffix = running > 0 ? `（裏で実行中の処理: ${running} 件）` : '';
      return { kind: 'done', title: 'Claude Code: 完了', body: `応答が終わりました${suffix}` };
    }
    case 'StopFailure': {
      // error は rate_limit のような種類の名前。それ以外の形の値は、外へ出さない
      const type = /^[a-z0-9_]{1,40}$/.test(input.error || '') ? `（${input.error}）` : '';
      return { kind: 'error', title: 'Claude Code: 中断', body: `API のエラーで止まりました${type}` };
    }
    case 'Notification':
      return { kind: 'input', title: 'Claude Code: 入力待ち', body: '許可か回答を待っています' };
    default:
      return null;
  }
}

function readOptionalFile(file) {
  try {
    return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

function isOffByEnv(kind) {
  const values = (process.env.CLAUDE_NOTIFY_OFF || '').toLowerCase().split(',').map((v) => v.trim());
  return values.includes('all') || values.includes(kind);
}

function isOffByConfig(kind) {
  const text = readOptionalFile(path.join(NOTIFY_DIR, 'config.json'));
  if (!text.trim()) return false;
  const { off } = JSON.parse(text);
  return Array.isArray(off) && off.includes(kind);
}

function isWsl() {
  return process.platform === 'linux' && /microsoft/i.test(os.release());
}

// 文は Base64 で渡し、フォルダ名の引用符などがスクリプトとして解釈されないようにする
function toastScript(texts) {
  const encoded = texts.map((t) => `'${Buffer.from(t, 'utf8').toString('base64')}'`).join(', ');
  // AppId は Windows PowerShell のもの。未登録の ID では通知が表示されないため
  return `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
  $lines = @(${encoded}) | ForEach-Object {
    '<text>{0}</text>' -f [Security.SecurityElement]::Escape([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($_)))
  }
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml("<toast><visual><binding template='ToastGeneric'>$($lines -join '')</binding></visual></toast>")
  $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
  $toast = New-Object Windows.UI.Notifications.ToastNotification $xml
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
} catch {
  [Console]::Error.Write('toast-error:' + $_.Exception.GetType().Name)
  exit 1
}
`;
}

function desktopCommand({ title, body }, folder) {
  if (process.platform === 'win32' || isWsl()) {
    const script = toastScript([title, body, folder].filter(Boolean));
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    return ['powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded]];
  }
  if (process.platform === 'darwin') {
    return ['osascript', [
      '-e', 'on run argv',
      '-e', 'display notification (item 2 of argv) with title (item 1 of argv) subtitle (item 3 of argv)',
      '-e', 'end run',
      title, body, folder,
    ]];
  }
  return ['notify-send', ['--', title, [body, folder].filter(Boolean).join('\n')]];
}

function sendDesktop(message, folder) {
  const [command, args] = desktopCommand(message, folder);
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, { timeout: DESKTOP_TIMEOUT_MS, windowsHide: true }, (error, stdout, stderr) => {
      if (!error) return resolve();
      // PowerShell は進捗なども標準エラーに書くことがあるため、印の付いた例外の種類名だけを取り出す
      const type = /toast-error:(\w+)/.exec(stderr)?.[1];
      let reason = type ? `終了コード ${error.code}、${type}` : `終了コード ${error.code}`;
      if (error.code === 'ENOENT') reason = 'コマンドがありません';
      else if (error.killed) reason = '時間切れ';
      return reject(new Error(`PC の通知を出せませんでした（${command}: ${reason}）`));
    });
    child.stdin?.end();
  });
}

async function sendNtfy({ title, body }) {
  const url = (process.env.NTFY_TOPIC_URL || readOptionalFile(path.join(NOTIFY_DIR, 'ntfy-url'))).trim().split(/\r?\n/)[0];
  if (!url) return;
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      // ヘッダーに日本語をそのまま入れられないため、RFC 2047 の形にする
      headers: { Title: `=?UTF-8?B?${Buffer.from(title, 'utf8').toString('base64')}?=` },
      body,
      signal: AbortSignal.timeout(NTFY_TIMEOUT_MS),
    });
    await response.arrayBuffer();
  } catch (error) {
    // 例外の文には送り先の URL が含まれることがあるため、種類だけを返す
    throw new Error(`ntfy へ送れませんでした（${error.name}）`);
  }
  if (!response.ok) throw new Error(`ntfy へ送れませんでした（HTTP の状態: ${response.status}）`);
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8').replace(/^﻿/, '');
}

// 失敗は終了コード 1 で返す。2 は Stop フックで応答の終了を止めてしまうため使わない
function fail(reasons) {
  process.stderr.write(reasons.join(' / '));
  process.exitCode = 1;
}

async function main() {
  let input;
  try {
    input = JSON.parse(await readStdin());
  } catch {
    return fail(['フックの入力を読めませんでした']);
  }
  const message = input && buildMessage(input);
  if (!message || isOffByEnv(message.kind)) return undefined;

  const failures = [];
  try {
    if (isOffByConfig(message.kind)) return undefined;
  } catch {
    // 設定が壊れていても通知は出し、直せるように理由を返す
    failures.push('~/.claude/notify/config.json を読めませんでした');
  }

  // フォルダ名は PC の通知にだけ添える。複数のリポジトリを見分けるため
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || '';
  const folder = projectDir ? path.basename(projectDir) : '';

  // 片方の通知が失敗しても、もう片方は出す
  const results = await Promise.allSettled([sendDesktop(message, folder), sendNtfy(message)]);
  for (const result of results) {
    if (result.status === 'rejected') failures.push(result.reason.message);
  }
  if (failures.length > 0) fail(failures);
  return undefined;
}

main();
