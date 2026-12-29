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
    { kind: 'value', severity: 'low', files: ['c.md'], topic: '「人が判断する」に反する書き方', detail: '内容 4', reason: '根拠 4', source: 'docs/values/v03.md' },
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
  // どの価値に反するかが、レポートだけで分かるようにする
  assert.match(report, /- 対象ファイル：`c\.md`\n {2}- 種別：価値に反する\n {2}- 価値の文：「人が判断する」に反する書き方\n/);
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

test('中身の違うレポートが既にあれば、上書きせずに失敗する', () => {
  const files = setup(auditOf([finding(1)], [group(1, ['F1'])]));
  fs.writeFileSync(files.report, 'ブラウザでの確認を書き足したレポート');
  const r = run(files.source);
  assert.equal(r.code, 1);
  assert.match(r.out, /^失敗: 中身の違うレポートが既にある/);
  assert.equal(read(files.report), 'ブラウザでの確認を書き足したレポート');
  assert.equal(fs.existsSync(files.groups), false);
});

test('同じ中身のレポートが既にあれば、書けたものとして扱う', () => {
  const files = setup(auditOf([finding(1)], [group(1, ['F1'])]));
  const first = run(files.source);
  const report = read(files.report);
  const again = run(files.source);
  assert.equal(again.code, 0, again.out);
  assert.equal(again.out, first.out);
  assert.equal(read(files.report), report);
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

// --- 書く側（Workflow） ---
// Workflow は自己完結で、import も require もできない。同じ処理を写して持つため、文字列で切り出して確かめる
const WORKFLOWS = Object.fromEntries(['code-audit-run', 'harness-audit-run', 'pr-review'].map((name) => [
  name, read(path.join(__dirname, '..', '..', 'plugins', 'aidd', 'workflows', `${name}.js`)).replace(/\r\n/g, '\n'),
]));
const SHARED = {
  PIECE: /^const PIECE = .*$/m,
  safeBase: /^function safeBase\([\s\S]*?^\}$/m,
  toPieces: /^function toPieces\([\s\S]*?^\}$/m,
  CHECK_JSON: /^const CHECK_JSON =\n(?: {2}.*\n)+/m,
  writeJson: /^async function writeJson\([\s\S]*?^\}$/m,
};
const cut = (name, key) => {
  const found = WORKFLOWS[name].match(SHARED[key]);
  assert.ok(found, `${name}.js に ${key} が無い。名前や形を変えたら、このテストも直す`);
  return found[0];
};
const shared = new Function(`${Object.keys(SHARED).map((key) => cut('code-audit-run', key)).join('\n')}\nreturn { PIECE, safeBase, toPieces, CHECK_JSON };`)();

test('JSON を分けて書く処理は、3 つの Workflow で同じ', () => {
  for (const key of Object.keys(SHARED)) {
    for (const name of ['harness-audit-run', 'pr-review']) assert.equal(cut(name, key), cut('code-audit-run', key), `${name}.js の ${key}`);
  }
});

test('Workflow が分けて書いた断片をつなぐと、レポートを組み立てられる', () => {
  const findings = range(60).map((i) => finding(i, { problem: `"引用符"・C:\\path・改行\n・問題 ${i}` }));
  const { findings: list, fixedPrev, groups, ...head } = auditOf(findings, range(30).map((i) => group(i, [`F${i}`])));
  const pieces = shared.toPieces(head, { findings: list, fixedPrev, groups }, 1);
  assert.ok(pieces.length > 1);
  assert.ok(pieces.every((p) => p.items <= shared.PIECE.items));
  assert.equal(pieces.reduce((n, p) => n + p.items, 0), 90);
  const files = setup(pieces.map((p) => p.text).join(''));
  const check = spawnSync(process.execPath, ['-e', shared.CHECK_JSON, files.source], { encoding: 'utf8' });
  assert.equal(check.stdout.trim(), 'notes=3 actions=1 findings=60 fixedPrev=0 groups=30');
  const r = run(files.source);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /原因の束: .*（30 束）\n指摘: 60 件/);
});

test('Workflow が 1 行目と一覧に付ける名前は、レポートを組み立てる側と同じ', () => {
  const expected = {
    'code-audit-run': [['version', 'tool', 'counts', 'intro', 'notes', 'actions'], ['findings', 'fixedPrev', 'groups']],
    'harness-audit-run': [['version', 'tool', 'counts', 'title', 'intro', 'notes', 'actions'], ['findings']],
  };
  for (const [name, [head, arrays]] of Object.entries(expected)) {
    const call = WORKFLOWS[name].match(/name: 'findings',\n[\s\S]*?head: \{(.*)\},\n\s*arrays: \{(.*)\},\n/);
    assert.ok(call, `${name}.js に、確定指摘を書く呼び出しが無い。形を変えたら、このテストも直す`);
    // 値の側にある同じ名前（todo: actions など）には当てない
    const has = (key) => new RegExp(`(?:^|,) *${key} *(?:[:,]|$)`);
    for (const key of head) assert.match(call[1], has(key), `${name}.js の head の ${key}`);
    for (const key of arrays) assert.match(call[2], has(key), `${name}.js の arrays の ${key}`);
    if (arrays.includes('groups')) assert.match(call[1], /counts: \{[^}]*\bgroups:/, `${name}.js の counts の groups`);
  }
});

test('書き出し先のブランチ名の記号は、コマンドとして動かない文字に置き換える', () => {
  const { safeBase } = shared;
  assert.equal(safeBase('tmp/issues-5-sample/pr-review_20260101_120000'), 'tmp/issues-5-sample/pr-review_20260101_120000');
  assert.equal(safeBase('tmp/日本語の名前/pr-review_1.md'), 'tmp/日本語の名前/pr-review_1');
  assert.equal(safeBase('C:\\Users\\Taro Yamada\\repo\\tmp\\b\\pr-review_1'), 'tmp/b/pr-review_1');
  assert.equal(safeBase(undefined), '');
  // git がブランチ名に許す記号
  for (const branch of ['x-$(id)', 'x-`id`', 'x;id', 'x|id', 'x&id', 'x"id"', "x'id'", 'x>id', 'x${IFS}id', 'x#!%=,+@{id}']) {
    assert.match(safeBase(`tmp/${branch}/pr-review_1`), /^tmp\/[\w.-]+\/pr-review_1$/, branch);
  }
});
