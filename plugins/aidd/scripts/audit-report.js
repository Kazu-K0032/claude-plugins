#!/usr/bin/env node
// 監査の _findings.json から、レポートと原因の束の一覧（_groups.md）を組み立てる（code-audit・harness-audit）。
// エージェント 1 体に全件を渡すと、指摘が多いとき（実測で 410 件・757 件）に依頼が長すぎて失敗するため、スクリプトで組み立てる。
// 使い方:
//   node audit-report.js <…_findings.json>
//     同じ名前の <…>.md（レポート）と、原因の束があれば <…>_groups.md を書く。
//     書けたら「レポート:」「原因の束:」「指摘:」の行を出し、終了コード 0。
//     書けなければ「失敗: <理由>」を出し、終了コード 1。使えない引数は終了コード 2。
// JSON として読めない・件数が合わない・中身の違うレポートが既にあるときは、何も書かない。
// レポートには、ブラウザでの確認の結果をスキルが書き足すことがあり、上書きすると消えるため。
// 同じ中身のレポートがあれば、書けたものとして扱う。書いた直後に監査が止まり、再開で同じ段をやり直すことがあるため。
// 入力の形は、workflows/code-audit-run.js・harness-audit-run.js（書く側）とそろえる（.claude/rules/duplicated-files.md）。
//   1 行目: { version, tool, counts: { total, high, medium, low, groups? }, title?, intro, notes: [行], actions: [行],
//   続き:     findings: [1 行 1 件], fixedPrev?: [1 行 1 件], groups?: [1 行 1 束] }
// 見出しの構成と書き方の正典は references/report-format.md。変えたら、ここもそろえて直す。

'use strict';

const fs = require('fs');

const VERSION = 1;
const SUFFIX = '_findings.json';
const SEVERITIES = ['high', 'medium', 'low'];

// 観点・根拠・種別の識別子と、レポートに書く日本語名。code-audit-run.js の VIEWPOINTS・BASIS、harness-audit-run.js の KIND_LEGEND と
// そろえる（.claude/rules/duplicated-files.md）。ここに無い識別子は、日本語名にならずそのまま出る
const VIEWPOINTS = {
  bug: 'バグ',
  gap: '考慮漏れ',
  spec: '仕様や構成との食い違い',
  dead: '不要なコード',
  perf: '非効率',
  design: '設計の整理',
  comment: 'コメントと実装の食い違い',
  layout: 'レイアウト耐性',
  delivery: '反映経路と環境の差',
  pair: '対になる部品の食い違い',
  input: '入力の型の網羅',
};
const BASIS = { spec: '仕様', general: '一般的な考慮' };
const KINDS = {
  rule: '規約違反',
  value: '価値に反する',
  drift: '規約のずれ',
  missing: '仕組みの欠け',
  contradiction: '値の矛盾',
  duplication: '重複記述',
  'reference-direction': '参照方向違反',
};

// 再現テストの雛形に付ける言語。無い拡張子は text にする
const LANGUAGES = {
  js: 'js', mjs: 'js', cjs: 'js', jsx: 'jsx', ts: 'ts', mts: 'ts', tsx: 'tsx', gs: 'js', vue: 'vue', svelte: 'svelte',
  py: 'python', rb: 'ruby', php: 'php', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', swift: 'swift', cs: 'csharp',
  c: 'c', h: 'c', cpp: 'cpp', dart: 'dart', sh: 'bash', bash: 'bash', ps1: 'powershell', sql: 'sql', tf: 'hcl', pl: 'perl',
};

// 見出しの深さが違うだけで、2 つのレポートは同じ順で組む
const TOOLS = {
  'code-audit': { heading: '##', finding: codeFinding, gap: true },
  'harness-audit': { heading: '###', finding: harnessFinding, gap: false },
};

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !args[0].endsWith(SUFFIX)) {
    print(`使えない引数: ${args.join(' ') || '（なし）'}（渡せるのは、名前が ${SUFFIX} で終わるファイル 1 つ）`);
    process.exitCode = 2;
    return;
  }
  const source = args[0];
  const base = source.slice(0, -SUFFIX.length);
  const reportFile = `${base}.md`;
  const groupsFile = `${base}_groups.md`;
  try {
    const data = load(source);
    // 先に両方を組み立てる。片方だけを書いて止まらないようにするため
    const report = renderReport(data);
    const written = fs.existsSync(reportFile);
    if (written && fs.readFileSync(reportFile, 'utf8') !== report) throw new Error(`中身の違うレポートが既にある（${reportFile}）`);
    const groups = data.groups.length ? renderGroups(data, reportFile) : null;
    // _groups.md には誰も書き足さないため、前の実行が途中まで書いたものは上書きする
    if (groups) fs.writeFileSync(groupsFile, groups);
    if (!written) fs.writeFileSync(reportFile, report, { flag: 'wx' });
    print(`レポート: ${reportFile}`);
    if (groups) print(`原因の束: ${groupsFile}（${data.groups.length} 束）`);
    print(`指摘: ${data.findings.length} 件（${SEVERITIES.map((s) => `${s} ${data.counts[s]}`).join('・')}）`);
  } catch (e) {
    print(`失敗: ${e.message}`);
    process.exitCode = 1;
  }
}

// 読んで、件数と番号が合うかを確かめる。合わないものを組み立てると、欠けたレポートが全件に見えるため
function load(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw new Error(`ファイルを読めない（${file}）`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`JSON として読めない（${file}。${oneLine(e.message)}）`);
  }
  if (!data || data.version !== VERSION || !Object.hasOwn(TOOLS, data.tool)) {
    throw new Error(`監査の指摘のファイルではない（version ${VERSION} と、tool の ${Object.keys(TOOLS).join('・')} だけを読める）`);
  }
  for (const key of ['notes', 'actions', 'findings']) {
    if (!Array.isArray(data[key])) throw new Error(`${key} が無い`);
  }
  data.groups = Array.isArray(data.groups) ? data.groups : [];
  data.fixedPrev = Array.isArray(data.fixedPrev) ? data.fixedPrev : [];

  const counts = data.counts || {};
  const same = (name, expected, actual) => {
    if (expected !== actual) throw new Error(`${name}の件数が合わない（1 行目は ${expected}・中身は ${actual}）`);
  };
  same('指摘', counts.total, data.findings.length);
  for (const s of SEVERITIES) same(` ${s} `, counts[s], data.findings.filter((f) => f.severity === s).length);
  same('原因の束', counts.groups || 0, data.groups.length);

  if (data.tool === 'code-audit') {
    const ids = new Set([...data.findings, ...data.fixedPrev].map((f) => f.id));
    if (ids.size !== data.findings.length + data.fixedPrev.length) throw new Error('指摘の番号が重なっている');
    const lost = data.groups.flatMap((g) => g.findingIds).find((id) => !ids.has(id));
    if (lost) throw new Error(`原因の束にある指摘 ${lost} が、一覧に無い`);
  }
  return data;
}

function renderReport(data) {
  const tool = TOOLS[data.tool];
  const lines = [`# ${data.tool} 実行結果`, ''];
  if (data.title) lines.push(`## ${data.title}`, '');
  lines.push(data.intro, '', ...data.notes.map((l) => (l ? `> ${escapeText(l)}` : '>')), '');
  for (const s of SEVERITIES) {
    const found = data.findings.filter((f) => f.severity === s);
    lines.push(`${tool.heading} ${s}`, '');
    if (!found.length) lines.push('なし', '');
    for (const f of found) lines.push(...tool.finding(f), ...(tool.gap ? [''] : []));
    if (found.length && !tool.gap) lines.push('');
  }
  lines.push(`${tool.heading} 推奨アクション`, '');
  lines.push(...(data.actions.length ? data.actions.map((a) => `1. ${prose(a)}`) : ['なし']), '');
  return lines.join('\n');
}

// 番号（F1 など）は見出しの先頭に書く。--recheck と、ブラウザでの確認が、番号で指摘を探すため
function codeFinding(f) {
  const prev = (Array.isArray(f.prev) ? f.prev : []).map((p) => {
    const state = p.status === 'unknown' ? 'が直ったかは確かめられなかった' : 'が直っていない';
    return `- 前回の ${p.id} ${state}${p.problem ? `（前回の問題：${prose(p.problem)}）` : ''}`;
  });
  return [
    `### ${f.id}${f.needsCheck ? '（要確認）' : ''} ${place(f)}`,
    '',
    `観点：${VIEWPOINTS[f.viewpoint] || f.viewpoint} / 原因の束：${f.groupId || 'なし'}${f.sweep ? ' / 同じ型の探索で見つけた' : ''}`,
    '',
    ...(f.needsCheck ? ['- 要確認：動的な呼び出しで使われうるため、参照を人が確かめる'] : []),
    ...prev,
    `- 問題：${prose(f.problem)}`,
    ...item('起きる条件', f.condition),
    ...item('影響', f.effect),
    `- 根拠：${place(f)}（${BASIS[f.basis] || f.basis}${f.source ? `：${prose(f.source)}` : ''}）`,
    ...item('経路', f.path, '  '),
    `- 直し方：${prose(f.fix)}`,
    ...testBlock(f),
  ];
}

function harnessFinding(f) {
  const files = Array.isArray(f.files) ? f.files : [];
  return [
    `- 対象ファイル：${files.length ? files.map(code).join('、') : '（無し）'}`,
    `  - 種別：${KINDS[f.kind] || f.kind}`,
    ...item('場所', f.location, '  '),
    // 規約違反の topic は決まりの文で、出典と根拠に出るため書かない。価値に反するは解釈を含むため、価値の文の引用（topic）を書く
    ...(f.kind === 'rule' ? [] : item(f.kind === 'value' ? '価値の文' : '項目', f.topic, '  ')),
    ...item('内容', f.detail, '  '),
    ...item('根拠', f.reason, '  '),
    ...item('出典', f.source, '  '),
  ];
}

// 再現テストの雛形。改行を残すためコードブロックにする
function testBlock(f) {
  let body = String(f.reproTest || '').replace(/\r\n?/g, '\n').trim();
  if (!body) return [];
  const ext = String(f.file).split('.').pop().toLowerCase();
  let language = Object.hasOwn(LANGUAGES, ext) ? LANGUAGES[ext] : 'text';
  const fenced = body.match(/^(`{3,})([\w+-]*)\n([\s\S]*?)\n?\1$/);
  if (fenced) {
    language = fenced[2] || language;
    body = fenced[3];
  }
  // 中身にバッククォートの並びがあっても途中で閉じないよう、それより長い囲みにする
  const longest = Math.max(2, ...(body.match(/`+/g) || []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return ['', '再現テストの雛形：', '', `${fence}${language}`, ...body.split('\n').map((l) => l.trimEnd()), fence];
}

function renderGroups(data, reportFile) {
  const byId = new Map([...data.findings, ...data.fixedPrev].map((f) => [f.id, f]));
  const heaviest = (list) => [...list].sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const lines = [
    '# code-audit 原因の束',
    '',
    `${reportFile} の確定指摘${data.fixedPrev.length ? 'と、直っていた前回の指摘' : ''}を、原因ごとにまとめたものです。直す計画（Issue・PR の分け方）を立てるときに使います。同じ型の探索で見つからなくても、無いとは限りません。`,
  ];
  for (const g of data.groups) {
    const found = g.findingIds.map((id) => byId.get(id));
    const now = found.filter((f) => !isFixed(f.id));
    const fixed = found.length - now.length;
    const count = now.length
      ? `${now.length} 件・最も重い ${heaviest(now)[0].severity}${fixed ? `。ほかに直った前回の指摘 ${fixed} 件` : ''}`
      : `直った前回の指摘 ${fixed} 件`;
    lines.push(
      '',
      `## ${g.id} ${prose(g.name)}（${count}）`,
      '',
      ...item('原因', g.cause),
      '- 代表の指摘：',
      ...heaviest(found).slice(0, 3).map((f) => `  - ${label(f.id)}（${place(f)}）${prose(f.problem)}`),
      `- 共通の直し方：${prose(g.fix)}`,
      `- 直す単位：${prose(g.unit)}`,
      `- 同じ型の探索：${prose(g.sweep)}`,
      `- 含む指摘：${g.findingIds.map(label).join('、')}`
    );
  }
  lines.push('');
  return lines.join('\n');
}

// 直っていた前回の指摘は、今回の番号と分けるため prev- が付いている
function isFixed(id) {
  return id.startsWith('prev-');
}

function label(id) {
  return isFixed(id) ? `前回の ${id.slice('prev-'.length)}（直った）` : id;
}

function place(f) {
  const line = oneLine(f.line);
  return code(line && line !== '-' ? `${f.file}:${line}` : f.file);
}

function code(text) {
  return `\`${oneLine(text).replace(/`/g, '')}\``;
}

// 値が空の項目は、行ごと書かない
function item(name, value, indent = '') {
  const text = prose(value);
  return text ? [`${indent}- ${name}：${text}`] : [];
}

function oneLine(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

function prose(value) {
  return escapeText(oneLine(value));
}

// コードスパンの外の < と * を打ち消す。<div> や src/**/*.js が、タグや強調として消えるため
function escapeText(text) {
  return text
    .split(/(`+[^`]*`+)/)
    .map((part, i) => (i % 2 ? part : part.replace(/[<*]/g, '\\$&')))
    .join('');
}

function print(line) {
  process.stdout.write(`${line}\n`);
}

main();
