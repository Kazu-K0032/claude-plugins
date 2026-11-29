#!/usr/bin/env node
// SessionStart フック。コミットできる状態になるたびに tmp.md へ下書きを書く手順（skills/commit/checkpoint-draft.md）の場所を出す。
//   additionalContext: Claude の文脈に入る文面（commit-draft.md）。毎セッション入れる
//   systemMessage: ユーザーに表示するお知らせ。aidd を入れて最初のセッションだけ出す
// 仕様: https://code.claude.com/docs/ja/hooks
// 環境変数 AIDD_COMMIT_DRAFT=off で何も出さない（下書きを促すのを止める）。

'use strict';

const fs = require('fs');
const path = require('path');

const NOTICE = [
  'aidd: 作業の区切り（1 つの目的の変更を終え、確かめが通ったとき）に、Claude が直したファイルを git add でステージに置き、tmp.md にコミットメッセージの下書きを書きます。コミットと push はしません。',
  'ステージを止めている場合は、ステージせずに下書きだけ書きます。',
  'このお知らせは初回だけ表示します。止めるには、環境変数 AIDD_COMMIT_DRAFT=off を設定してください。',
].join('\n');

// 表示済みの印。プラグインの更新後も残るデータ用フォルダ（CLAUDE_PLUGIN_DATA）に置く
const NOTICE_MARKER = 'commit-draft-notice-shown';

// 文面（commit-draft.md）の中で、手順のファイルの絶対パスに置き換える印
const PATH_PLACEHOLDER = '<checkpoint-draft.md のパス>';

// 手順の本体。このフックの 1 つ上のフォルダ（プラグインの場所）の skills/commit にある
const PROCEDURE_FILE = path.resolve(__dirname, '..', 'skills', 'commit', 'checkpoint-draft.md');

function main() {
  if ((process.env.AIDD_COMMIT_DRAFT || '').toLowerCase() === 'off') return;

  const output = {};
  const context = readContext();
  if (context) output.hookSpecificOutput = { hookEventName: 'SessionStart', additionalContext: context };
  // 文脈を出せないときは、お知らせも出さない。Claude が下書きを書かないのに、書くと知らせないため
  if (context && markNoticeShown()) output.systemMessage = NOTICE;
  if (Object.keys(output).length === 0) return;

  // JSON で返す場合、標準出力は JSON だけにする必要がある
  process.stdout.write(JSON.stringify(output));
}

function readContext() {
  try {
    // 手順のファイルが無いときは、存在しないファイルを指さないよう、何も出さない
    if (!fs.existsSync(PROCEDURE_FILE)) return '';
    const text = fs.readFileSync(path.join(__dirname, 'commit-draft.md'), 'utf8');
    return text.split(PATH_PLACEHOLDER).join(PROCEDURE_FILE);
  } catch {
    // 文面が読めなくても、セッションの開始は妨げない
    return '';
  }
}

// 初回なら印を置いて true を返す。印を置けない環境では、毎回お知らせが出るのを避けるため false を返す
function markNoticeShown() {
  const dataDir = process.env.CLAUDE_PLUGIN_DATA;
  if (!dataDir) return false;
  const marker = path.join(dataDir, NOTICE_MARKER);
  try {
    if (fs.existsSync(marker)) return false;
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(marker, new Date().toISOString() + '\n');
    return true;
  } catch {
    return false;
  }
}

main();
