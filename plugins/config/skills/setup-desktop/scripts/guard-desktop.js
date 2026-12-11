#!/usr/bin/env node
// PreToolUse フック: agent-desktop（デスクトップを操作するツール）でアプリを閉じる操作を、実行前の確認に回す。
// VS Code や端末が閉じると、動いている Claude Code のセッションごと止まり、保存していない作業が消えるため。
//
// 権限ルール（settings.json の ask・deny）と役割を分ける。ルールは MCP のツールの引数を見られないため、
// 引数の中身で決まるもの（Alt+F4・一括実行の中身）をここで見る。
// agent-desktop が入っていない PC では、当たる操作が無いため、何も出さずに終わる。
'use strict';

const CLOSE_REASON = 'アプリを閉じる操作です。VS Code や端末が閉じると、Claude Code のセッションごと止まります。対象を確かめてから承認してください。';
const ALT_F4_REASON = 'Alt+F4 は前面のウィンドウを閉じます。前面が VS Code や端末でないことを確かめてから承認してください。';
const MOUSE_REASON = '座標のマウス操作は、前面にある別のアプリに届くため止めています。要素を指定する操作（click @ref など）を使ってください。';
const UNKNOWN_REASON = 'agent-desktop の操作の中身を読み取れませんでした。アプリを閉じる操作でないことを確かめてから承認してください。';

const ask = (reason) => ({ permissionDecision: 'ask', permissionDecisionReason: reason });
const deny = (reason) => ({ permissionDecision: 'deny', permissionDecisionReason: reason });

// Bash・PowerShell・Monitor のコマンドを判定する
function checkCommand(command) {
  // 行末の \（PowerShell はバッククォート）で分けた行をつなぎ、引用符と \ を除く。
  // close-"app" のように、シェルが同じ語にする形も拾うため
  const text = command.replace(/[\\`]\r?\n/g, ' ').replace(/["'`\\]/g, '');
  // 一括実行は JSON を複数行で書けるため、改行をまたいで探す
  if (/agent-desktop[^;&|]*\sbatch\s[^;&|]*mouse-/i.test(text)) return deny(MOUSE_REASON);
  // agent-desktop.exe の形は、deny のルール（agent-desktop で始まる形）に当たらない
  if (/agent-desktop\.(exe|cmd)\b[^;&|\n]*\smouse-/i.test(text)) return deny(MOUSE_REASON);
  if (/agent-desktop[^;&|\n]*close-app/i.test(text) || /agent-desktop[^;&|]*\sbatch\s[^;&|]*close-app/i.test(text)) {
    return ask(CLOSE_REASON);
  }
  if (/agent-desktop[^;&|\n]*alt\+f4/i.test(text) || /agent-desktop[^;&|]*\sbatch\s[^;&|]*alt\+f4/i.test(text)) {
    return ask(ALT_F4_REASON);
  }
  return null;
}

const isAltF4 = (value) => {
  const keys = String(value).toLowerCase().replace(/\s/g, '').split('+');
  return keys.includes('alt') && keys.includes('f4');
};

// MCP の一括実行（commands_json は {command, args} の配列を文字列にしたもの）を判定する
function checkBatch(commandsJson) {
  let commands;
  try {
    commands = JSON.parse(commandsJson);
  } catch {
    return ask(UNKNOWN_REASON);
  }
  if (!Array.isArray(commands)) return ask(UNKNOWN_REASON);

  let result = null;
  for (const item of commands) {
    const name = String(item?.command ?? '').toLowerCase().replace(/_/g, '-');
    // 拒否は確認より優先するため、見つけた時点で返す
    if (name.startsWith('mouse-')) return deny(MOUSE_REASON);
    if (name === 'close-app') result = ask(CLOSE_REASON);
    // args の形（オブジェクト・配列）を決めつけず、中のどこかに Alt+F4 があれば当てる
    if (name === 'press' && /alt\s*\+\s*f4/i.test(JSON.stringify(item?.args ?? ''))) result ??= ask(ALT_F4_REASON);
  }
  return result;
}

function decide(input) {
  const tool = String(input.tool_name ?? '');
  const params = input.tool_input ?? {};
  if (tool.endsWith('__desktop_press')) return isAltF4(params.combo) ? ask(ALT_F4_REASON) : null;
  if (tool.endsWith('__desktop_batch')) return checkBatch(params.commands_json);
  return typeof params.command === 'string' ? checkCommand(params.command) : null;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  raw += chunk;
});
process.stdin.on('end', () => {
  let result;
  try {
    result = decide(JSON.parse(raw));
  } catch {
    // 判定できないときは止める側に倒す。ただし、無関係なコマンドまで確認にしないよう、agent-desktop を含むときだけ
    result = /agent-desktop/i.test(raw) ? ask(UNKNOWN_REASON) : null;
  }
  if (result) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...result } }));
  }
});
