// audit-report.js（監査の _findings.json から、レポートと原因の束を組み立てるスクリプト）のテスト。
// 使い方: node --test .github/scripts/audit-report.test.js

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '..', '..', 'plugins', 'aidd', 'scripts', 'audit-report.js');
const SEVERITIES = ['high', 'medium', 'low'];

const finding = (i, over = {}) => ({
  id: `F${i}`,
  severity: SEVERITIES[i % 3],
  viewpoint: 'bug',
  file: `src/file-${i}.js`,
  line: String(i),
  problem: `問題 ${i}`,
  condition: `条件 ${i}`,
  effect: `影響 ${i}`,
  path: `経路 ${i}`,
  basis: 'spec',
  source: 'docs/specs/app.md',
  fix: `直し方 ${i}`,
  reproTest: '',
  needsCheck: false,
  groupId: `G${i}`,
  ...over,
});
const group = (i, findingIds, over = {}) => ({
  id: `G${i}`, name: `束 ${i}`, cause: `原因 ${i}`, fix: `共通の直し方 ${i}`, unit: `単位 ${i}`, sweep: '探していない', findingIds, ...over,
});
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

function countsOf(findings, groups) {
  return {
    total: findings.length,
    ...Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length])),
    ...(groups ? { groups: groups.length } : {}),
  };
}

function auditOf(findings, groups = [], over = {}) {
  return {
    version: 1, tool: 'code-audit', counts: countsOf(findings, groups), intro: '冒頭の文。', notes: ['範囲：全体', '', '- 一覧'], actions: ['G1 を直す'],
    findings, fixedPrev: [], groups, ...over,
  };
}

function setup(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-report-'));
  const base = path.join(dir, 'code-audit_20260101_120000');
  fs.writeFileSync(`${base}_findings.json`, typeof data === 'string' ? data : JSON.stringify(data));
  return { report: `${base}.md`, groups: `${base}_groups.md`, source: `${base}_findings.json` };
}

function run(...args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim() };
}
const read = (file) => fs.readFileSync(file, 'utf8');
const lines = (text, pattern) => text.split('\n').filter((l) => pattern.test(l));

function assertNothingWritten(files, r, pattern) {
  assert.equal(r.code, 1);
  assert.match(r.out, pattern);
  assert.equal(fs.existsSync(files.report), false);
  assert.equal(fs.existsSync(files.groups), false);
}

test('指摘 1,500 件・束 1,500 個でも、全件を書く', () => {
  const findings = range(1500).map((i) => finding(i));
  const files = setup(auditOf(findings, findings.map((f, i) => group(i + 1, [f.id]))));
  const r = run(files.source);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /指摘: 1500 件（high 500・medium 500・low 500）/);

  const report = read(files.report);
  const ids = lines(report, /^### F\d+ /).map((l) => l.match(/F\d+/)[0]);
  assert.equal(new Set(ids).size, 1500);
  // 重大度の見出しの下に、その重大度の指摘だけが入る
  const [, high, medium, low] = report.split(/^## (?:high|medium|low|推奨アクション)$/m);
  for (const section of [high, medium, low]) assert.equal(lines(section, /^### F/).length, 500);
  assert.equal(lines(read(files.groups), /^## G\d+ /).length, 1500);
});

test('見出しは 4 つで、注記・観点・根拠・推奨アクションを書く', () => {
  const files = setup(auditOf([finding(3)], [group(1, ['F3'])]));
  run(files.source);
  const report = read(files.report);
  assert.deepEqual(lines(report, /^## /), ['## high', '## medium', '## low', '## 推奨アクション']);
  assert.match(report, /^# code-audit 実行結果\n\n冒頭の文。\n\n> 範囲：全体\n>\n> - 一覧\n/);
  assert.match(report, /### F3 `src\/file-3\.js:3`\n\n観点：バグ \/ 原因の束：G3\n\n- 問題：問題 3\n- 起きる条件：条件 3\n- 影響：影響 3\n- 根拠：`src\/file-3\.js:3`（仕様：docs\/specs\/app\.md）\n {2}- 経路：経路 3\n- 直し方：直し方 3\n/);
  assert.equal(lines(report, /^なし$/).length, 2);
  assert.match(report, /## 推奨アクション\n\n1\. G1 を直す\n$/);
});

test('指摘が 0 件なら、4 つの見出しとも「なし」にし、_groups.md を書かない', () => {
  const files = setup(auditOf([], [], { actions: [] }));
  assert.equal(run(files.source).code, 0);
  assert.equal(lines(read(files.report), /^なし$/).length, 4);
  assert.equal(fs.existsSync(files.groups), false);
});

test('要確認・同じ型・前回の指摘を書き分ける', () => {
  const findings = [
    finding(1, { needsCheck: true }),
    finding(2, { sweep: true }),
    finding(3, { prev: [{ id: 'F7', status: 'remaining' }, { id: 'B1', status: 'unknown', problem: '前の文' }] }),
  ];
  const fixedPrev = [{ id: 'prev-F9', severity: 'high', file: 'src/old.js', line: '9', problem: '直った問題' }];
  const groups = [group(1, ['F1', 'F2', 'F3', 'prev-F9']), group(2, ['prev-F9'])];
  const files = setup(auditOf(findings, groups, { fixedPrev }));
  assert.equal(run(files.source).code, 0);
  const report = read(files.report);
  assert.match(report, /### F1（要確認） `src\/file-1\.js:1`/);
  assert.match(report, /原因の束：G2 \/ 同じ型の探索で見つけた/);
  assert.match(report, /- 前回の F7 が直っていない\n- 前回の B1 が直ったかは確かめられなかった（前回の問題：前の文）/);
  const text = read(files.groups);
  assert.match(text, /## G1 束 1（3 件・最も重い high。ほかに直った前回の指摘 1 件）/);
  assert.match(text, /## G2 束 2（直った前回の指摘 1 件）/);
  assert.match(text, /- 含む指摘：F1、F2、F3、前回の F9（直った）/);
});

test('改行・タグ・コードブロックが入っていても、レポートの形が崩れない', () => {
  const reproTest = "```ts\ntest('x', () => {\n  // ## high\n})\n```";
  const files = setup(auditOf([
    finding(1, { problem: '1 行目\n## high\n<div> と src/**/*.js と `<b>`', reproTest }),
    finding(2, { reproTest: '準備\n```\n操作' }),
  ]));
  assert.equal(run(files.source).code, 0);
  const report = read(files.report);
  assert.match(report, /- 問題：1 行目 ## high \\<div> と src\/\\\*\\\*\/\\\*\.js と `<b>`/);
  assert.match(report, /```ts\ntest\('x', \(\) => \{\n {2}\/\/ ## high\n\}\)\n```\n/);
  assert.match(report, /````js\n準備\n```\n操作\n````\n/);
  assert.equal(lines(report, /^## /).length, 4);
});

test('harness-audit は、見出しを 1 段下げて書く', () => {
  const findings = [
    { kind: 'rule', severity: 'high', files: ['docs/a.md'], topic: '決まりの文', location: '3 行目', detail: '内容 1', reason: '根拠 1', source: 'CLAUDE.md' },
    { kind: 'missing', severity: 'low', files: [], topic: '削除を止めるフック', detail: '内容 2', reason: '根拠 2', source: '設計思想の要約' },
    { kind: 'contradiction', severity: 'low', files: ['a.md', 'b.md'], topic: 'ポート番号', detail: '内容 3', reason: '根拠 3' },
  ];
  const files = setup({
    version: 1, tool: 'harness-audit', counts: countsOf(findings), title: '監査 20260101_120000（branch: main）', intro: 'この監査は…', notes: ['範囲：全体'], actions: ['`docs/a.md` を直す'], findings,
  });
  const r = run(files.source);
  assert.equal(r.code, 0, r.out);
  const report = read(files.report);
  assert.match(report, /^# harness-audit 実行結果\n\n## 監査 20260101_120000（branch: main）\n\nこの監査は…\n/);
  assert.deepEqual(lines(report, /^### /), ['### high', '### medium', '### low', '### 推奨アクション']);
  assert.match(report, /- 対象ファイル：`docs\/a\.md`\n {2}- 種別：規約違反\n {2}- 場所：3 行目\n {2}- 内容：内容 1\n {2}- 根拠：根拠 1\n {2}- 出典：CLAUDE\.md\n/);
  assert.match(report, /- 対象ファイル：（無し）\n {2}- 種別：仕組みの欠け\n {2}- 項目：削除を止めるフック\n/);
  assert.match(report, /- 対象ファイル：`a\.md`、`b\.md`\n {2}- 種別：値の矛盾\n {2}- 項目：ポート番号\n/);
  assert.equal(fs.existsSync(files.groups), false);
});

test('JSON として読めなければ、何も書かずに失敗する', () => {
  const files = setup('{"version":1,"tool":"code-audit","findings":[');
  assertNothingWritten(files, run(files.source), /^失敗: JSON として読めない/);
});

test('件数・束・番号が合わなければ、何も書かずに失敗する', () => {
  const two = [finding(1), finding(2)];
  const cases = [
    [auditOf(two, [], { counts: { ...countsOf(two), total: 3 } }), /指摘の件数が合わない（1 行目は 3・中身は 2）/],
    [auditOf(two, [], { counts: { ...countsOf(two), high: 1 } }), / high の件数が合わない/],
    [auditOf(two, [group(1, ['F1'])], { counts: { ...countsOf(two), groups: 2 } }), /原因の束の件数が合わない/],
    [auditOf([finding(1), finding(1)]), /番号が重なっている/],
    [auditOf(two, [group(1, ['F1', 'F8'])]), /F8 が、一覧に無い/],
    [auditOf(two, [], { tool: 'pr-review' }), /監査の指摘のファイルではない/],
  ];
  for (const [data, pattern] of cases) {
    const files = setup(data);
    assertNothingWritten(files, run(files.source), pattern);
  }
});

test('レポートが既にあれば、上書きせずに失敗する', () => {
  const files = setup(auditOf([finding(1)], [group(1, ['F1'])]));
  fs.writeFileSync(files.report, 'ブラウザでの確認を書き足したレポート');
  const r = run(files.source);
  assert.equal(r.code, 1);
  assert.match(r.out, /^失敗: レポートが既にある/);
  assert.equal(read(files.report), 'ブラウザでの確認を書き足したレポート');
  assert.equal(fs.existsSync(files.groups), false);
});

test('_groups.md だけが残っていても、レポートを書ける', () => {
  const files = setup(auditOf([finding(1)], [group(1, ['F1'])]));
  fs.writeFileSync(files.groups, '途中まで');
  assert.equal(run(files.source).code, 0);
  assert.match(read(files.groups), /^# code-audit 原因の束/);
});

test('_findings.json でないファイルは、終了コード 2 で断る', () => {
  assert.equal(run('report.md').code, 2);
  assert.equal(run().code, 2);
});
