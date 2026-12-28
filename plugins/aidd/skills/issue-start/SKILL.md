---
name: issue-start
description: 指定した Issue に着手し、実装と PR の下書きまで進める。Issue の記述を今のコード・引用元と突き合わせて確かめ、Issue に紐づく作業用のブランチを作って移動し、自分を担当者にする。関係する ADR を読み、計画モードで決めることを選択肢の質問で詰めて計画を作り、承認後に実装し、docs-sync の手順で文書の追従を点検して直す。決めた仕様で Issue を更新し、決めたことを ADR にするかを聞き、実装したファイルをステージに置き、コミットメッセージを tmp.md に、PR 本文と検証コメントを tmp/ に書いて終わる。コミット・push はしない。`--issue-only` を付けると、ブランチと実装は行わず、確認と要件の詰めのあと Issue の本文の更新だけを行う。`--implement-only` を付けると、Issue の記述の確認・計画モード・本文の書き換えを省き、変えるファイルの一覧の承認だけを取って実装から PR の下書きまで進める。Issue に取りかかる時に使用する
argument-hint: "<Issue番号|URL> [--issue-only（任意。省略時は着手の手順を全部行う。付けると Issue の本文の更新だけ行う）] [--implement-only（任意。省略時は着手の手順を全部行う。付けると Issue の確認と本文の更新を省いて実装する）]"
disable-model-invocation: true
allowed-tools: Bash(gh issue view:*), Bash(gh repo view:*), Bash(gh pr list:*), Bash(git status:*), Bash(git branch --show-current), Bash(git branch --list *), Bash(git check-ignore:*), Bash(date:*), Read, Glob, Grep, AskUserQuestion, Edit(tmp.md), Edit(tmp/*/commit/**), Edit(tmp/*/issue-start/*.md), Edit(tmp/*/pr-create_*.md), Edit(tmp/*/pr-verify_*.md), Edit(tmp/*/docs-sync_*.md)
---

# Issue の着手

Issue の記述を今のコードと突き合わせ、作業用のブランチを用意し、要件を詰めてから実装する。実装の後は、文書の点検・Issue の更新と、コミットメッセージ・PR の下書きまで済ませる。

- 外へ書き込むもの：GitHub には、ブランチの作成（手順 5）・担当者の追加（手順 6）・Issue の本文の更新（手順 9・14）・見送った理由のコメント（選ばれたときだけ。手順 3）の 4 つだけ。ほかに `tmp.md` と `tmp/` の下書き・レポート
- 人がすること：計画の承認、コミット・push、PR の作成

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/issue-checks.md` | 手順 1〜3 で、Issue と今の状態を集め、記述を確かめて判定するとき |
| `${CLAUDE_PLUGIN_ROOT}/references/ai-research.md` | 手順 2 で、引用元を確かめた結果を扱うとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/errors.md`・`comment-template.md` | 止めるとき・コメントするとき・書き込みに失敗した（止められた）とき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/branch-setup.md`・`${CLAUDE_PLUGIN_ROOT}/references/tmp-ignore.md` | 手順 4・5 で、ブランチを用意するとき |
| `${CLAUDE_PLUGIN_ROOT}/references/base-branch.md` | 手順 5 で、ブランチの規約と起点のブランチを決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/requirements-tree.md` | 手順 7・8 で、計画モードに入れなかったときと、要件を詰めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/issue-only.md` | `--issue-only` のとき、手順の通し方を決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/implement-only.md` | `--implement-only` のとき、手順の通し方と承認の取り方を決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/issue-update.md` | 手順 9・14 で、Issue の本文を書き換えるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/implementation.md` | 手順 10〜13・15・16 で、実装・検査・ADR を聞く・ステージに置くとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/docs-check.md`・`${CLAUDE_PLUGIN_ROOT}/skills/docs-sync/` | 手順 12 で、文書の追従を点検するとき |
| `${CLAUDE_PLUGIN_ROOT}/references/short-body.md`・`${CLAUDE_PLUGIN_ROOT}/scripts/body_length.js` | Issue の本文・コメントを書いて数えるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/adr/SKILL.md` | 手順 2 で ADR の一覧を探すとき（「出力先」）、手順 13 で ADR にするかを聞く前と作るとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/commit/` の `SKILL.md`・`commit-rule.md`・`output-format.md`・`split-within-file.md`・`ci-run-url.md`・`batch-script.md` | 手順 15 で、コミットメッセージと一括コミットのスクリプトを作るとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/pr-create/` の `SKILL.md`・`pr-body-guide.md`・`verify-comment-template.md`、`${CLAUDE_PLUGIN_ROOT}/references/ai-check-lines.md` | 手順 16 で、PR の下書きを作るとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/issue-start/result-template.md` | 手順 17 で結果を伝えるとき、手順 3 で止めるとき |
| `${CLAUDE_PLUGIN_ROOT}/references/ask-no-answer.md` | 質問に回答が無いまま返ったとき |

## 想定している引数

`$ARGUMENTS` の先頭は Issue の番号か URL。空なら質問する。`gh` は両方を受け付けるため、そのまま渡す。ほかの言葉は補足として手順 8 の計画に入れる。知らない `--` のオプションは聞く。取れない・今いるリポジトリと違うときは、`errors.md` の「中断するとき」に従う。

| 指定 | 動き |
| --- | --- |
| `--issue-only`（「本文だけ」なども同じ） | 手順 1〜3・7〜9・17 だけ行う |
| `--implement-only`（「実装だけ」なども同じ） | 手順 1・4〜6・10〜17 だけ行う。`--issue-only` と両方なら聞く |

## 出力先

`tmp/<ブランチ名>/` の下に書く。ブランチ名の `/` は `-` に置き換える。`<ts>` は `date +%Y%m%d_%H%M%S` で取る。

- `issue-start/`：書き換える前の Issue の本文（`<ts>_issue_before.md`。書き換えるたびに残す）、反映する本文（`<ts>_issue.md`）、計画モードに入れなかったときの計画（`<ts>_plan.md`）
- 直下：PR 本文と検証コメント（`pr-create_<ts>.md`・`pr-verify_<ts>.md`）、点検のレポート（`docs-sync_<ts>.md`）
- `work/<目的>/`：実装中の作業用の一時ファイル（手順 10）
- `commit/` とルートの `tmp.md`：`commit` の下書き

## 手順

### 1. Issue と今の状態を集める

`issue-checks.md` の「集める」のコマンドを実行する。

### 2. Issue の記述を確かめる

`issue-checks.md` の「確かめること」の表を、上から全て当てる。

### 3. 判定する

`issue-checks.md` の「判定」で判定する。前提が崩れていれば、`errors.md` に従って止める。

### 4. 作業ツリーを確かめる

`branch-setup.md` の「作業ツリーを確かめる」に従う。

### 5. ブランチを用意する

`base-branch.md` でブランチの規約と起点のブランチを決め、`branch-setup.md` に従って、紐づいたブランチへ移動するか新しく作る。手順 12・16 の差分と報告でも、この起点を使う。

### 6. 自分を担当者に足す

手順 1 の担当者に自分が入っていなければ、`gh issue edit <番号> --add-assignee @me` で足す。

### 7. 計画モードに入る

確認の結果（判定・チェックリストに無い修正箇所・食い違い・決めることの一覧）を短く示し、`EnterPlanMode` で計画モードに入る。計画モードでは計画ファイルしか編集できないため、Issue の更新と実装は承認の後に行う。

### 8. 要件を詰めて計画を作る

`requirements-tree.md` に従い、決めることを問いにして聞き、計画を書いて承認を取る。

### 9. Issue に決めた仕様を反映する

計画の承認の後、実装の前に、`issue-update.md` の手順で反映する。実装中に、Issue とコードが食い違わないようにするため。

### 10. 実装する

`implementation.md` の「実装する」に従い、計画どおりに直す。直した・作ったファイルは控えておく。

### 11. 検査する

`implementation.md` の「検査する」に従い、検査を実行する。

### 12. 文書の追従を点検する

`docs-check.md` に従い、`docs-sync` の手順で点検し、指摘を推奨どおりに直す。

### 13. ADR にするかを聞く

`implementation.md` の「ADR にするかを聞く」に従う。

### 14. Issue のタスクを更新する

手順 9 と同じ手順（`issue-update.md`）で、実装で埋まったタスクにチェックを入れる。

### 15. ステージに置き、コミットメッセージを作る

手順 10・12 で控えたファイルと、手順 13 で作った ADR・一覧を、`implementation.md` の「ステージに置く」に従って置く。続けて `commit` の `SKILL.md` の手順で、コミットメッセージを `tmp.md` に書く。

### 16. PR の下書きを作る

`pr-create` の `SKILL.md` の手順で、PR 本文と検証コメントを書く。差分は `implementation.md` の「下書きに使う差分」に従う。

### 17. 結果を伝えて終わる

`result-template.md` の形で伝える。

## 禁止事項

- ❌ 前提が崩れていると判定したのに、ブランチを作ること
- ❌ 未コミットの変更があるのに、扱いを聞かずにブランチを作る・移動すること
- ❌ 起点のブランチに push していないコミットがあるのに、扱いを聞かずにブランチを作ること
- ❌ Issue のラベルや既存のコメントを変えること
- ❌ 書き換える前の本文を `tmp/` に書き出さずに、Issue の本文を書き換えること
- ❌ スクリプトで数えずに、Issue の本文を書き換える・コメントすること（Node.js が無い・実行を断られたときを除く）
- ❌ ユーザーが選んでいないのに、Issue にコメントすること
- ❌ 既存の担当者を外すこと
- ❌ マージ前の紐づいたブランチがあるのに、聞かずに新しく作ること
- ❌ ブランチ名・起点のブランチを、このスキルの例やリポジトリの慣習から決め打ちすること
- ❌ 引用元で確かめていない引用を「確認済み」と書くこと
- ❌ 決めることを聞かずに、推奨案で実装すること
- ❌ 計画（`--implement-only` では変えるファイルの一覧）の承認の前に、計画ファイル以外を編集すること
- ❌ コミット・push すること
- ❌ ファイルを消すこと
- ❌ 実装と関係ないファイルをステージに置くこと

$ARGUMENTS
