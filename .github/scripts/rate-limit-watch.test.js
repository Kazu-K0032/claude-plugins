// rate-limit-watch.js（利用上限の監視と、リセットの待機）のテスト。
// 値のファイルを一時フォルダに書き、間隔を短くした子プロセスで動かして、出た行を確かめる。
// 使い方: node --test .github/scripts/rate-limit-watch.test.js

'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '..', '..', 'plugins', 'aidd', 'scripts', 'rate-limit-watch.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rate-limit-watch-'));
let count = 0;

const inSeconds = (n) => Math.floor(Date.now() / 1000) + n;
const HOUR = 3600;
const five = (used, resetsAt = inSeconds(HOUR)) => ({ five_hour: { used_percentage: used, resets_at: resetsAt } });
const seven = (used) => ({ seven_day: { used_percentage: used, resets_at: inSeconds(48 * HOUR) } });

// 書き途中を読まれないよう、本物の statusline.js と同じく、一時ファイルに書いて改名する
function write(file, data) {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, typeof data === 'string' ? data : JSON.stringify(data));
  // Windows では、監視が読んでいる最中の改名が断られることがあるため、少し待ってやり直す
  for (let left = 50; ; left--) {
    try {
      fs.renameSync(temp, file);
      return;
    } catch (e) {
      if (left === 0 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}

function limitsFile(data) {
  const file = path.join(dir, `limits-${++count}.json`);
  if (data !== undefined) write(file, data);
  return file;
}

// 動かして、出た行と終了コードを返す。終わらなければ 20 秒で止め、テストを失敗させる
function start(file, args = [], env = {}) {
  const clean = { ...process.env, CLAUDE_RATE_LIMIT_GUARD: '', CLAUDE_RATE_LIMIT_THRESHOLD: '', ...env };
  const child = spawn(process.execPath, [SCRIPT, '--file', file, '--interval', '0.1', ...args], { env: clean });
  let out = '';
  const state = { child, exited: false, output: () => out.trim() };
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const timer = setTimeout(() => child.kill(), 20000);
  state.done = new Promise((resolve) => {
    child.on('close', (code) => {
      clearTimeout(timer);
      state.exited = true;
      resolve({ code, line: out.trim() });
    });
  });
  return state;
}
const run = (file, args, env) => start(file, args, env).done;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('rate-limit-watch.js', { concurrency: 8 }, () => {
  test('--once は、使用率としきい値を 1 行で出す', async () => {
    const r = await run(limitsFile({ ...five(23), ...seven(41) }), ['--once']);
    assert.equal(r.code, 0);
    assert.match(r.line, /^使用率: 5時間枠 23%.*7日枠 41%.*しきい値 90%$/);
  });

  test('--once は、5 時間枠が無ければ「値なし」を出す', async () => {
    assert.match((await run(limitsFile(seven(41)), ['--once'])).line, /^値なし: 5 時間枠の値が無い/);
  });

  test('しきい値に達したら「停止」を出す', async () => {
    assert.match((await run(limitsFile(five(90)))).line, /^停止: 5時間枠の使用率 90%/);
  });

  test('環境変数でしきい値を変えられる', async () => {
    const r = await run(limitsFile(five(50)), [], { CLAUDE_RATE_LIMIT_THRESHOLD: '50' });
    assert.match(r.line, /^停止: .*しきい値 50% 以上/);
  });

  test('最初から 5 時間枠が無ければ「値なし」で終わる', async () => {
    assert.match((await run(limitsFile(seven(41)))).line, /^値なし: 5 時間枠の値が無い/);
  });

  test('監視中に 5 時間枠が消えても続け、次にしきい値へ達したら止める', async () => {
    const file = limitsFile({ ...five(50), ...seven(41) });
    const w = start(file);
    // 枠を一度読ませてから消す。PC が混んでいると起動に 1 秒を超えるため、長めに待つ
    await wait(4000);
    write(file, seven(41));
    await wait(1000);
    assert.equal(w.exited, false, `枠が消えた後も動いている（出た行: ${w.output()}）`);
    write(file, { ...five(95), ...seven(41) });
    assert.match((await w.done).line, /^停止: 5時間枠の使用率 95%/);
  });

  test('--resumed は、最初から 5 時間枠が無くても続ける', async () => {
    const file = limitsFile(seven(41));
    const w = start(file, ['--resumed']);
    await wait(1000);
    assert.equal(w.exited, false, '枠が無くても動いている');
    write(file, { ...five(92), ...seven(41) });
    assert.match((await w.done).line, /^停止: 5時間枠の使用率 92%/);
  });

  test('--resumed でも、ファイルが無い・読めない・古いときは「値なし」で終わる', async () => {
    const stale = limitsFile(five(10));
    const old = new Date(Date.now() - 4 * 60 * 1000);
    fs.utimesSync(stale, old, old);
    const [missing, broken, aged] = await Promise.all([
      run(limitsFile(), ['--resumed']),
      run(limitsFile('{'), ['--resumed']),
      run(stale, ['--resumed']),
    ]);
    assert.match(missing.line, /^値なし: 値のファイルが無い/);
    assert.match(broken.line, /^値なし: 値のファイルを読めない/);
    assert.match(aged.line, /^値なし: 値のファイルが 4 分更新されていない/);
  });

  test('--wait-reset は、リセットを過ぎるまで待ってから「再開してよい」を出す', async () => {
    const resetsAt = inSeconds(3);
    const w = start(limitsFile({ ...five(91, resetsAt), ...seven(41) }), ['--wait-reset']);
    const r = await w.done;
    assert.ok(Date.now() >= resetsAt * 1000, 'リセットの前に終わっていない');
    assert.match(r.line, /^再開してよい: .*7日枠の使用率 41%・しきい値 90%$/);
  });

  test('--wait-reset は、もうリセットされて枠が無ければ、すぐに「再開してよい」を出す', async () => {
    assert.match((await run(limitsFile(seven(41)), ['--wait-reset'])).line, /^再開してよい:/);
  });

  test('--wait-reset は、始めたときの使用率がしきい値より小さければ、次のリセットを待たずに「再開してよい」を出す', async () => {
    const r = await run(limitsFile({ ...five(3, inSeconds(5 * HOUR)), ...seven(41) }), ['--wait-reset']);
    assert.match(r.line, /^再開してよい:/);
  });

  test('--wait-reset は、7 日枠がしきい値以上なら「再開しない」を出す', async () => {
    const r = await run(limitsFile({ ...five(91, inSeconds(1)), ...seven(90) }), ['--wait-reset']);
    assert.match(r.line, /^再開しない: 7日枠の使用率 90% が、しきい値 90% 以上/);
  });

  test('--wait-reset は、リセットの後に 7 日枠を読めなければ、待ってから「再開しない」を出す', async () => {
    const r = await run(limitsFile(five(91, inSeconds(1))), ['--wait-reset', '--give-up', '1']);
    assert.match(r.line, /^再開しない: リセットの後、7 日枠の値を読めない/);
  });

  test('--wait-reset は、リセットの後に遅れて 7 日枠を読めたら「再開してよい」を出す', async () => {
    const file = limitsFile(five(91, inSeconds(1)));
    const w = start(file, ['--wait-reset', '--give-up', '15']);
    await wait(2500);
    assert.equal(w.exited, false, '読めるのを待っている');
    write(file, seven(41));
    assert.match((await w.done).line, /^再開してよい:/);
  });

  test('--wait-reset は、新しい 5 時間枠もしきい値以上なら、次のリセットまで待つ', async () => {
    const file = limitsFile({ ...five(91, inSeconds(8)), ...seven(41) });
    const w = start(file, ['--wait-reset']);
    // 最初の枠を読ませてから差し替える。起動の前に差し替えると、新しい枠を最初の枠として待つだけになる
    await wait(4000);
    const next = inSeconds(7);
    write(file, { ...five(95, next), ...seven(41) });
    const r = await w.done;
    assert.ok(Date.now() >= next * 1000, '次のリセットの前に終わっていない');
    assert.match(r.line, /^再開してよい:/);
  });

  test('--wait-reset は、値のファイルが無ければ「再開しない」を出す', async () => {
    assert.match((await run(limitsFile(), ['--wait-reset'])).line, /^再開しない: 値のファイルが無い/);
  });

  test('CLAUDE_RATE_LIMIT_GUARD=off では、監視も再開もしない', async () => {
    const off = { CLAUDE_RATE_LIMIT_GUARD: 'off' };
    const file = limitsFile({ ...five(95), ...seven(41) });
    const [watching, waiting] = await Promise.all([run(file, [], off), run(file, ['--wait-reset'], off)]);
    assert.match(watching.line, /^無効:/);
    assert.match(waiting.line, /^再開しない: CLAUDE_RATE_LIMIT_GUARD=off/);
  });

  test('一緒に使えない引数は、終了コード 2 で断る', async () => {
    const r = await run(limitsFile(), ['--resumed', '--wait-reset']);
    assert.equal(r.code, 2);
    assert.match(r.line, /1 つだけ渡す/);
  });
});
