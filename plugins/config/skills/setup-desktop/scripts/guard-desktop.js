#!/usr/bin/env node
// PreToolUse フック: agent-desktop（デスクトップを操作するツール）でアプリを閉じる操作を、実行前の確認に回す。
// VS Code や端末が閉じると、動いている Claude Code のセッションごと止まり、保存していない作業が消えるため。
//
// 権限ルール（settings.json の ask・deny）で当たらないものを、ここで見る。
// - 引数の中身で決まるもの（終了のキー・一括実行の中身）。ルールは MCP のツールの引数を見られないため
// - agent-desktop で始まらない呼び方（agent-desktop.exe・npx・パス指定など）の終了とマウス操作
// agent-desktop が入っていない PC では、当たる操作が無いため、何も出さずに終わる。
'use strict';

const CLOSE_REASON = 'アプリを閉じる操作です。VS Code や端末が閉じると、Claude Code のセッションごと止まります。対象を確かめてから承認してください。';
const CLOSE_KEY_REASON = 'アプリを閉じるキー（Alt+F4・Cmd+Q など）です。前面が VS Code や端末でないことを確かめてから承認してください。';
const MOUSE_REASON = '座標のマウス操作は、前面にある別のアプリに届くため止めています。要素を指定する操作（click @ref など）を使ってください。';
const UNKNOWN_REASON = 'agent-desktop の操作の中身を読み取れませんでした。アプリを閉じる操作でないことを確かめてから承認してください。';

const ask = (reason) => ({ permissionDecision: 'ask', permissionDecisionReason: reason });
const deny = (reason) => ({ permissionDecision: 'deny', permissionDecisionReason: reason });

// 拒否は確認より優先する
const strongest = (results) =>
  results.find((r) => r?.permissionDecision === 'deny') ?? results.find(Boolean) ?? null;

// Alt+F4、macOS の Cmd+Q・Cmd+Option+Esc。Shift などを足した形も当てる
function isCloseCombo(value) {
  const keys = new Set(String(value).toLowerCase().replace(/\s/g, '').split('+'));
  const alt = keys.has('alt') || keys.has('option');
  const cmd = ['cmd', 'command', 'meta', 'win', 'super'].some((key) => keys.has(key));
  return (alt && keys.has('f4')) || (cmd && keys.has('q')) || (cmd && alt && (keys.has('esc') || keys.has('escape')));
}

// args の形（オブジェクト・配列）を決めつけず、中の文字列をすべて取り出す
function strings(value) {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
}

// 一括実行（{command, args} の配列を文字列にしたもの）を判定する。CLI の batch と MCP の desktop_batch で同じ
function checkBatch(commandsJson) {
  let commands;
  try {
    commands = JSON.parse(commandsJson);
  } catch {
    return ask(UNKNOWN_REASON);
  }
  if (!Array.isArray(commands)) return ask(UNKNOWN_REASON);

  return strongest(
    commands.map((item) => {
      const name = String(item?.command ?? '').toLowerCase().replace(/_/g, '-');
      if (name.startsWith('mouse-')) return deny(MOUSE_REASON);
      if (name === 'close-app') return ask(CLOSE_REASON);
      if (name === 'press' && strings(item?.args).some(isCloseCombo)) return ask(CLOSE_KEY_REASON);
      return null;
    }),
  );
}

// ヒアドキュメントの中身は、シェルに渡すとき以外は実行されないため除く（コミット文などを誤って止めないため）
function dropHeredocs(command) {
  const lines = command.split('\n');
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    kept.push(lines[i]);
    const mark = lines[i].match(/(?<!<)<<(?!<)-?\s*(['"]?)([A-Za-z_]\w*)\1/);
    if (!mark || /(^|[|;&]\s*)(bash|sh|zsh|pwsh|powershell)\b/.test(lines[i])) continue;
    const end = lines.findIndex((line, j) => j > i && line.trim() === mark[2]);
    if (end > i) i = end;
  }
  return kept.join('\n');
}

// コマンドを、シェルが実行する単位と、引用符を除いた語に分ける。
// 引用符の中の ; & | は区切りにしない。& を含む URL を入力する一括実行などで、後ろの操作を見落とさないため
function splitCommand(command, powershell) {
  const escape = powershell ? '`' : '\\';
  const separators = powershell ? ';&|\n(){}' : ';&|\n(){}`';
  const segments = [];
  let words = [];
  let word = null;
  let quote = null;
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endSegment = () => {
    endWord();
    if (words.length) segments.push(words);
    words = [];
  };

  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (quote === '"' && c === escape && '"\\$`'.includes(command[i + 1] ?? '\0')) word += command[++i];
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      word ??= '';
    } else if (c === escape && i + 1 < command.length) {
      const next = command[++i];
      // 行末の \（PowerShell はバッククォート）は、行の続き
      if (next === '\r') i++;
      else if (next !== '\n') word = (word ?? '') + next;
    } else if (c === '#' && word === null) {
      while (i + 1 < command.length && command[i + 1] !== '\n') i++;
    } else if (separators.includes(c)) {
      endSegment();
    } else if (/\s/.test(c)) {
      endWord();
    } else {
      word = (word ?? '') + c;
    }
  }
  endSegment();
  return segments;
}

const baseName = (word) => word.split(/[\\/]/).pop().toLowerCase().replace(/\.(exe|cmd|ps1)$/, '');
// agent-desktop、agent-desktop.exe、agent-desktop@1.3.1、agent-desktop-win32-x64.exe
const isTool = (word) => /^agent-desktop(-(win32|darwin|linux)[\w-]*)?(@[\w.-]+)?$/.test(baseName(word));

// 後ろに書いたコマンドを実行する語
const WRAPPERS = new Set([
  'sudo', 'env', 'time', 'nohup', 'command', 'exec', 'nice', 'timeout', 'stdbuf', 'setsid', 'winpty',
  'if', 'then', 'elif', 'else', 'while', 'do', '!', 'npx', 'pnpx', 'bunx', 'npm', 'pnpm', 'yarn', 'bun',
]);
// 引数の文字列などを、コマンドとして実行する語。中身は確かには読めないため、拒否ではなく確認にする
const RUNNERS = new Set([
  'bash', 'sh', 'zsh', 'dash', 'pwsh', 'powershell', 'cmd', 'wsl', 'ssh', 'eval', 'xargs',
  'iex', 'invoke-expression', 'start-process', 'start',
]);

function commandStart(words) {
  if (words[1] === '=') return 2; // PowerShell の $x = ...
  const i = words.findIndex((w) => !/^\w+=/.test(w));
  return i < 0 ? words.length : i;
}

// 実行する語が agent-desktop なら、その位置を返す。名前を引数に書いただけ（grep など）は -1
function toolIndex(words) {
  const start = commandStart(words);
  if (start >= words.length) return -1;
  if (isTool(words[start])) return start;
  if (!WRAPPERS.has(baseName(words[start]))) return -1;
  return words.findIndex((w, i) => i > start && isTool(w));
}

function runsText(words) {
  const first = words[commandStart(words)];
  if (first === undefined) return false;
  const name = baseName(first);
  return RUNNERS.has(name) || (WRAPPERS.has(name) && words.some((w) => RUNNERS.has(baseName(w))));
}

const mentionsDanger = (text) => {
  const plain = text.replace(/["'`\\]/g, '');
  return (
    /agent-desktop/i.test(plain) &&
    (/close-app|mouse-/i.test(plain) || plain.split(/[^\w+]+/).some(isCloseCombo))
  );
};

// サブコマンドの前に置ける共通オプションのうち、値を取るもの
const VALUE_OPTIONS = new Set([
  '--screenshot', '--session', '--agent-id', '--trace', '-w', '--wait-for', '--wait-for-gone', '--wait-timeout',
]);

// agent-desktop に渡す引数を判定する。サブコマンドを見るため、入力する文字列の中の mouse- などは当てない
function checkTool(args) {
  let at = 0;
  while (at < args.length && args[at].startsWith('-')) at += VALUE_OPTIONS.has(args[at]) ? 2 : 1;
  const sub = String(args[at] ?? '').toLowerCase();
  const rest = args.slice(at + 1);
  if (sub.startsWith('mouse-')) return deny(MOUSE_REASON);
  if (sub === 'close-app') return ask(CLOSE_REASON);
  if (sub === 'press' && rest.some(isCloseCombo)) return ask(CLOSE_KEY_REASON);
  if (sub === 'batch' && !rest.includes('--help')) {
    return checkBatch(rest.find((a) => a.trim().startsWith('[')) ?? rest.find((a) => !a.startsWith('-')));
  }
  return null;
}

// Bash・PowerShell・Monitor のコマンドを判定する
function checkCommand(command, powershell) {
  const segments = splitCommand(dropHeredocs(command), powershell);
  const direct = strongest(
    segments.map((words) => {
      const i = toolIndex(words);
      return i < 0 ? null : checkTool(words.slice(i + 1));
    }),
  );
  if (direct) return direct;
  // bash -c "..." や "$(...)" の中
  const hidden =
    (segments.some(runsText) && mentionsDanger(command)) ||
    segments.some((words) => words.some((w) => w.includes('$(') && mentionsDanger(w)));
  return hidden ? ask(UNKNOWN_REASON) : null;
}

function decide(input) {
  const tool = String(input.tool_name ?? '');
  const params = input.tool_input ?? {};
  if (tool.endsWith('__desktop_press')) return isCloseCombo(params.combo) ? ask(CLOSE_KEY_REASON) : null;
  if (tool.endsWith('__desktop_batch')) return checkBatch(params.commands_json);
  return typeof params.command === 'string' ? checkCommand(params.command, tool === 'PowerShell') : null;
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
