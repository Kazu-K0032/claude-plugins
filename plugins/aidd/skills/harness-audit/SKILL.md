---
name: harness-audit
description: リポジトリが、本マーケットプレイスの設計思想（AIDD × DocDD）とそのリポジトリの規約に合うかを、全体・差分（今のブランチの変更）・パス（ディレクトリかファイル）から範囲を選んで監査する。規約違反・価値に反する箇所・規約のずれ・土台の仕組みの欠けと、ファイル間の値の矛盾・重複記述・参照方向違反を見る。実行前にトークンを多く使うことと、対象の件数・総量・エージェント数の見込みを示して続けるかを聞き、Workflow（harness-audit-run）で各指摘を敵対的に検証して tmp/<ブランチ名>/harness-audit_<yyyymmdd_hhmmss>.md に出力する。init-repo から作り直した後や、統合ブランチ（develop・stg・main）へのマージ前の最終チェック（全体）と、PR の前の確認（差分）に使用する
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, AskUserQuestion, Bash(git branch --show-current), Bash(git check-ignore:*), Bash(gh pr view:*)
argument-hint: "[範囲（任意。省略時は全体・差分・パスから質問する。例: --diff、plugins/aidd docs）]"
---

# ハーネス監査（harness-audit）

リポジトリが、本マーケットプレイスの設計思想（AIDD × DocDD）と、そのリポジトリの規約に合っているかを監査する。範囲は全体・差分・パスから選べる。全体は、`/project:init-repo` からハーネスやツールを作り直した後と、統合ブランチ（develop・stg・main など）へマージする前の最終チェックに使う。差分は、PR の前に、ブランチで変えたファイルだけを安く見るために使う。

- 外へ書き込むもの：`tmp/<ブランチ名>/harness-audit_<yyyymmdd_hhmmss>.md` のレポートと、同じ名前の `_findings.json`（確定した指摘）（Workflow が書く）。検出とレポートだけを行い、ファイルは直さない
- 人がすること：始める前に、進めるかを選ぶ。見込みを見て、続けるかと、止まったら自動で再開するかを選ぶ。レポートの指摘を読み、直すかを決める

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/references/tmp-ignore.md` | 手順 1 の前に、`tmp/` の除外を確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/references/audit-scope.md` | 手順 2・3 で、範囲と対象を決めるとき・差分が使えないとき |
| `${CLAUDE_PLUGIN_ROOT}/references/base-branch.md` | 手順 3 で、差分のマージ先を決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/harness-audit/viewpoints.md` | 監査で何を見るか（観点・物差し・範囲を絞ったときに見るもの・扱わないもの）を確かめる・説明するとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/harness-audit/estimate.md` | 手順 4・5 で、見込みを数え、続けるかを聞くとき |
| `${CLAUDE_PLUGIN_ROOT}/workflows/harness-audit-run.js` | 手順 4・5 で見込みを出すとき。監査の本体。段ごとのモデルと effort は `MODELS`、束ね方は `BATCH`、横断の突合の分け方は `DETECT_GROUP`、体数の上限は `planned` の式と `AGENT_PLAN_LIMIT` が正典 |
| `${CLAUDE_PLUGIN_ROOT}/references/audit-usage.md` | 手順 1・4〜7 で、進めるかを聞くとき・利用上限を扱うとき・自動で再開するとき |
| `${CLAUDE_PLUGIN_ROOT}/scripts/rate-limit-watch.js` | 手順 1・4・6 で、使用率を見る・監視する・リセットを待つスクリプト |
| `${CLAUDE_PLUGIN_ROOT}/scripts/audit-report.js` | 手順 6 で `args` にパスを渡すとき。`_findings.json` からレポートを組み立てるスクリプト |
| `${CLAUDE_PLUGIN_ROOT}/references/harness-principles.md` | 手順 6 で Workflow を呼ぶとき。監査の物差しになる、設計思想の要約。本文を Workflow に渡す |
| `${CLAUDE_PLUGIN_ROOT}/skills/harness-audit/run-args.md` | 手順 6 で、Workflow に渡す `args` を作るとき |
| `${CLAUDE_PLUGIN_ROOT}/references/workflow-unavailable.md` | 手順 1・6 で Workflow が使えないとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/harness-audit/errors.md` | 手順 7 で、戻り値に `stopped` か途中で止まった段があったとき・レポートを書けなかったとき |
| `${CLAUDE_PLUGIN_ROOT}/references/ask-no-answer.md` | 質問に回答が無いまま返ったとき |

## 想定している引数

`$ARGUMENTS` は、監査の範囲。`--diff` なら差分、パス（空白区切り。ディレクトリかファイル）ならパス、空なら質問で選ぶ。`--diff` とパスが混ざっていたら、選び直してもらう（`audit-scope.md`）。無いパスと、`--diff`・パス以外の指定は使わず、使える指定を示して聞く。

## 出力先

Workflow が `tmp/<ブランチ名>/harness-audit_<yyyymmdd_hhmmss>.md` にレポートを、確定した指摘を同じ名前の `_findings.json` に書く。分けて書いた断片は `tmp/<ブランチ名>/work/harness-audit/` に残る。ブランチ名の `/` は `-` に置き換える（規約は `aidd` の `README.md` の「ブランチ名の `/` は `-` に置き換える」）。

手順 1 の前に、`tmp-ignore.md` で `tmp/` の除外を確かめる。

## 手順

### 1. Workflow が使えるかを確かめ、進めるかを聞く

`Workflow` ツールが使えるツールの中に無ければ（遅延読み込みのツールは `ToolSearch` で探す）、`workflow-unavailable.md` に従って終わる。範囲と見込みを決めた後で使えないと分かるのを避けるため。

使えたら、`audit-usage.md` の「最初の承認」で、トークンを非常に多く使うことを伝え、進めるかを聞く。やめるなら終わる。

### 2. 範囲を決める

`audit-scope.md` の「範囲の種類」で、全体・差分・パスのどれかに決める。

### 3. 対象を列挙する

`audit-scope.md` の「対象を列挙する」で、追跡中のテキストファイルを列挙する。差分なら、同じファイルの「差分の対象を決める」で、マージ先と比べて変えたファイルに絞る。

### 4. 見込みを出す

`estimate.md` で、手順 3 の一覧から見込みを数えて示し、`audit-usage.md` の「見込みに添えること」で利用上限の案内を添える。一度の実行で 5 時間枠を使い切ることがあるため。

### 5. 続けるかを聞く

`estimate.md` の「続けるかを聞く」の選択肢で、`AskUserQuestion` で選んでもらう。しきい値で止まったときに自動で再開するかも、同時に聞く。Workflow からは利用者に質問できないため、このスキルで聞く。

### 6. Workflow を呼ぶ

`harness-principles.md` を Read し、`run-args.md` の形で `args` を作る（JSON の値のまま渡し、文字列にしない）。Workflow ツールで、`name` に `aidd:harness-audit-run` と `args` を渡して呼ぶ。

- 名前で呼べなければ、`scriptPath` に `${CLAUDE_PLUGIN_ROOT}/workflows/harness-audit-run.js` を渡して呼ぶ
- どちらでも呼べなければ、`workflow-unavailable.md` に従う
- 呼んだら実行の ID を控え、`audit-usage.md` の「監視」に従う。監視で止めたら、自動の再開が選ばれていれば同じファイルの「自動の再開」で続け、いなければ手順 7 へ進む

### 7. 報告する

Workflow の戻り値から、次を伝えて終わる。戻り値に `stopped` があれば、`errors.md` に従う。

- レポートと、確定した指摘の `_findings.json`（戻り値の `findingsFile`）のパス。前後は、半角スペースか改行で区切る（規約は `aidd` の `README.md` の「出力先のパスは、前後を区切って伝える」）
- 範囲（差分なら比べた先と根拠）と、範囲の外にした件数。範囲の外は見ていない
- モデルと effort（戻り値の `models`）
- 監査したファイル数・確定した指摘の数・指摘の候補の数
- 仕組みの欠けを見たか（`presence`。`checked` は見た、`not-installed` は印が無く見ていない、`no-principles` は要約が無く見ていない、`failed` は判定の段が止まった。`failed` なら再実行を勧める）
- 当てはまる規約が無かったファイルの数と、検証していない候補の数（0 でなければ）
- 途中で止まった段（`failed`・`notInspected`・`detectFailed`・`uncheckedMissing`）が 0 でなければ、`errors.md` の「途中で止まった段があったとき」に従う
- `file` が `null` なら、`errors.md` の「レポートだけ書けなかったとき」に従う。それでも書けなければ、上の件数を戻り値から伝える
- 監視の結果（`audit-usage.md` の「報告に書くこと」）

## 禁止事項

- ❌ 見込みを示して聞かずに、Workflow を呼ぶ
- ❌ 選ばれていないのに、止めた監査を自動で再開する
- ❌ 利用者に伝えずに、対象を減らす（範囲の外にしたファイル・除いたファイル・当てはまる規約が無いファイルは件数を示す）
- ❌ 範囲を絞ったのに、範囲の外との矛盾・重複が無かったと伝える（見つからないだけで、無いとは限らない）
- ❌ 監査の結果を受けて、対象のファイルを直す（レポートの出力だけにとどめる）
- ❌ 設計思想の要約にも、このリポジトリの規約にも無い根拠で指摘する

## 保守

- 監査の本体は Workflow の `harness-audit-run` で、このスキルはその入口になる
- 手順 6 の実行の前に、Workflow の許可プロンプトが出る。`allowed-tools` に `Workflow` を入れていないため
- `rate-limit-watch.js`・`audit-report.js` の実行と `TaskStop` は、`allowed-tools` に入れない（P1）。`Bash(node:*)` はどのスクリプトも通し、`TaskStop` は止めるタスクを絞れないため
- `allowed-tools` の 3 つの `Bash` は、`docs-sync` と同じ読み取り。`git diff` は、前方一致の規則ではオプションを除けず書き込みも通すため、`git fetch` は書き込み先が `tmp/` に決まらないため入れず、許可プロンプトを通す（P1）
