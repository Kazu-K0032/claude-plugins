#!/usr/bin/env node
// 利用上限の 5 時間枠の使用率を読み、しきい値に達したら 1 行を出して終わる（code-audit・harness-audit の監視）。
// 値は config:setup-global の statusline.js が書く rate-limits.json から読む。
//   形: { "five_hour": { "used_percentage": n, "resets_at": n }, "seven_day": { ... } }（resets_at は Unix 秒）
//   形を変えるときは、statusline.js（書く側）と references/audit-usage.md も直す。
// 使い方:
//   --once            今の使用率とリセット時刻を「使用率:」の 1 行で出して終わる。値が無ければ「値なし:」
//   引数なし          30 秒ごとに読み、「停止:」「値なし:」「無効:」のどれかを 1 行出して終わる
//   --resumed         引数なしと同じ。最初から 5 時間枠が無くても、リセットの直後とみなして続ける（自動で再開した直後の監視）
//   --wait-reset      5 時間枠のリセットを待ち、「再開してよい:」「再開しない:」のどちらかを 1 行出して終わる
//   --file <パス>     値のファイル（テスト用。既定は ~/.claude/statusline/rate-limits.json）
//   --interval <秒>   読む間隔（テスト用。既定は 30）
//   --give-up <秒>    --wait-reset で、リセットの後に値を読めるのを待つ長さ（テスト用。既定は 300）
// 環境変数 CLAUDE_RATE_LIMIT_GUARD=off で監視しない。CLAUDE_RATE_LIMIT_THRESHOLD（1〜100、既定 90）でしきい値を変える。

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_FILE = path.join(os.homedir(), '.claude', 'statusline', 'rate-limits.json');
const DEFAULT_INTERVAL_SECONDS = 30;
const DEFAULT_GIVE_UP_SECONDS = 5 * 60;
const DEFAULT_THRESHOLD = 90;
// ステータスラインの refreshInterval（60 秒）を 2 回逃しても、古いとはみなさない長さ
const STALE_MS = 3 * 60 * 1000;

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    process.stdout.write(`${e.message}\n`);
    process.exitCode = 2;
    return;
  }
  const limit = threshold();

  if (opts.once) {
    print(onceLine(opts.file, limit));
    return;
  }
  if (guardOff()) {
    print(opts.waitReset
      ? '再開しない: CLAUDE_RATE_LIMIT_GUARD=off のため、使用率を見ない'
      : '無効: CLAUDE_RATE_LIMIT_GUARD=off のため、監視しない');
    return;
  }
  if (opts.waitReset) waitReset(opts, limit);
  else watch(opts, limit);
}

function watch(opts, limit) {
  // リセットを過ぎた枠は、Claude Code も statusline.js も渡さない。一度読めた枠が消えたら、リセットの直後とみなして続ける
  let seen = opts.resumed;
  const tick = () => {
    const r = readLimits(opts.file, Date.now());
    if (r.missing && !(r.noFive && seen)) {
      print(`値なし: ${r.missing}。監視なしで続ける`);
      return;
    }
    if (r.five) {
      seen = true;
      if (r.five.used >= limit.value) {
        print(`停止: 5時間枠の使用率 ${Math.round(r.five.used)}% が、しきい値 ${limit.value}% 以上${limit.note}${resetText(r.five)}`);
        return;
      }
    }
    setTimeout(tick, opts.interval * 1000);
  };
  tick();
}

// 始めたときに読んだリセットの時刻を、今の時刻と比べて待つ。待つ間は値のファイルを読まない。
// 1 回の長い setTimeout にしないのは、PC がスリープすると、その分だけ遅れるため
function waitReset(opts, limit) {
  const start = readLimits(opts.file, Date.now());
  if (start.missing && !start.noFive) {
    print(`再開しない: ${start.missing}`);
    return;
  }
  // 待つのは、始めたときの使用率がしきい値以上のときだけ。枠が無い・使用率が低いときは、待機を始める前にリセットされていて、
  // 新しい枠のリセットまで待つと、すぐ再開できるのに最大 5 時間止まるため
  let resetsAt = start.five && start.five.used >= limit.value ? start.five.resetsAt : 0;
  if (resetsAt === null) {
    print('再開しない: 5 時間枠のリセットの時刻が分からない');
    return;
  }
  let giveUpAt = null;
  const tick = () => {
    const now = Date.now();
    if (now < resetsAt * 1000) {
      setTimeout(tick, opts.interval * 1000);
      return;
    }
    if (giveUpAt === null) giveUpAt = now + opts.giveUp * 1000;
    const r = readLimits(opts.file, now);
    if (!r.seven) {
      if (now >= giveUpAt) {
        print(`再開しない: リセットの後、7 日枠の値を読めない（${r.missing || '7 日枠の値が無い'}）`);
        return;
      }
      setTimeout(tick, opts.interval * 1000);
      return;
    }
    const seven = `7日枠の使用率 ${Math.round(r.seven.used)}%`;
    if (r.seven.used >= limit.value) {
      print(`再開しない: ${seven} が、しきい値 ${limit.value}% 以上${limit.note}${resetText(r.seven)}`);
      return;
    }
    // ほかのセッションが新しい枠を使っていると、再開してもすぐに止まるため、次のリセットまで待つ
    if (r.five && r.five.used >= limit.value) {
      if (r.five.resetsAt === null) {
        print('再開しない: 新しい 5 時間枠もしきい値以上で、リセットの時刻が分からない');
        return;
      }
      resetsAt = r.five.resetsAt;
      giveUpAt = null;
      setTimeout(tick, opts.interval * 1000);
      return;
    }
    print(`再開してよい: 5時間枠がリセットされた。${seven}・しきい値 ${limit.value}%${limit.note}`);
  };
  tick();
}

function parseArgs(argv) {
  const opts = {
    once: false,
    resumed: false,
    waitReset: false,
    file: DEFAULT_FILE,
    interval: DEFAULT_INTERVAL_SECONDS,
    giveUp: DEFAULT_GIVE_UP_SECONDS,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--once') opts.once = true;
    else if (arg === '--resumed') opts.resumed = true;
    else if (arg === '--wait-reset') opts.waitReset = true;
    else if (arg === '--file' && i + 1 < argv.length) opts.file = argv[++i];
    else if (arg === '--interval' && i + 1 < argv.length) opts.interval = Number(argv[++i]);
    else if (arg === '--give-up' && i + 1 < argv.length) opts.giveUp = Number(argv[++i]);
    else throw new Error(`使えない引数: ${arg}（使えるのは --once・--resumed・--wait-reset・--file <パス>・--interval <秒>・--give-up <秒>）`);
  }
  if ([opts.once, opts.resumed, opts.waitReset].filter(Boolean).length > 1) {
    throw new Error('--once・--resumed・--wait-reset は、1 つだけ渡す');
  }
  if (!(opts.interval > 0)) throw new Error('--interval には正の秒数を渡す');
  if (!(opts.giveUp >= 0)) throw new Error('--give-up には 0 以上の秒数を渡す');
  return opts;
}

function guardOff() {
  return (process.env.CLAUDE_RATE_LIMIT_GUARD || '').trim().toLowerCase() === 'off';
}

// 範囲の外の値は使わず既定に戻し、そのことを行に添える
function threshold() {
  const raw = (process.env.CLAUDE_RATE_LIMIT_THRESHOLD || '').trim();
  if (!raw) return { value: DEFAULT_THRESHOLD, note: '' };
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 1 && n <= 100) return { value: n, note: '' };
  return {
    value: DEFAULT_THRESHOLD,
    note: `（CLAUDE_RATE_LIMIT_THRESHOLD の ${raw} は 1〜100 の外のため、${DEFAULT_THRESHOLD}% を使う）`,
  };
}

function onceLine(file, limit) {
  const r = readLimits(file, Date.now());
  if (r.missing) return `値なし: ${r.missing}`;
  const parts = [`5時間枠 ${Math.round(r.five.used)}%${resetText(r.five)}`];
  if (r.seven) parts.push(`7日枠 ${Math.round(r.seven.used)}%${resetText(r.seven)}`);
  parts.push(`しきい値 ${limit.value}%${limit.note}`);
  let line = `使用率: ${parts.join('・')}`;
  if (r.five.used >= limit.value) line += '（5時間枠がしきい値以上）';
  if (guardOff()) line += '。監視は無効（CLAUDE_RATE_LIMIT_GUARD=off）';
  return line;
}

// 値が無い・古い・5 時間枠が無いときは、理由を missing に入れて返す。
// ファイルは読めて 5 時間枠だけが無いときは noFive を立てる。リセットの直後も、この形になるため
function readLimits(file, now) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return { missing: `値のファイルが無い（${file}）` };
  }
  const age = now - stat.mtimeMs;
  if (age >= STALE_MS) {
    return { missing: `値のファイルが ${Math.floor(age / 60000)} 分更新されていない（${file}）` };
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { missing: `値のファイルを読めない（${file}）` };
  }
  const five = windowOf(data, 'five_hour', now);
  const seven = windowOf(data, 'seven_day', now);
  if (!five) return { missing: `5 時間枠の値が無い（${file}）`, noFive: true, seven };
  return { five, seven };
}

function windowOf(data, key, now) {
  const w = data && data[key];
  if (!w || typeof w.used_percentage !== 'number') return null;
  const resetsAt = typeof w.resets_at === 'number' ? w.resets_at : null;
  // リセットを過ぎた枠は、使用率が 0 に戻っている
  if (resetsAt !== null && resetsAt * 1000 <= now) return { used: 0, resetsAt: null, reset: true };
  return { used: w.used_percentage, resetsAt, reset: false };
}

function resetText(w) {
  if (w.resetsAt === null) return '';
  const d = new Date(w.resetsAt * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `（リセット ${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}）`;
}

function print(line) {
  process.stdout.write(`${line}\n`);
}

main();
