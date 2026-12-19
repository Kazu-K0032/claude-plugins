---
name: code-audit
description: コードからシステム全体を把握し、機能ごとに起こりうるケースを洗い出して、バグ・考慮漏れ・仕様や構成との食い違い・不要なコード・非効率・設計の整理・コメントと実装の食い違い・レイアウト耐性・反映経路と環境の差などを、全体・差分（今のブランチの変更）・パス（ディレクトリかファイル）から範囲を選んで監査する。実行前にトークンを多く使うことと、対象の件数・総量・エージェント数の見込みを示して続けるかを聞き、Workflow（code-audit-run）で各候補を敵対的に検証して tmp/<ブランチ名>/code-audit_<yyyymmdd_hhmmss>.md に出力する。確定した指摘は原因の束にまとめ、同じ型の箇所を全体から探す。テストの方針の文書があれば指摘に再現テストの雛形を付け、--recheck では前回の指摘が直ったかも確かめる。コードやテストは実行しない。リリース前の点検や、大きな変更の後に、システムそのものの不具合を全体から探すときに使用する
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, AskUserQuestion, Bash(git branch --show-current), Bash(git check-ignore:*), Bash(gh pr view:*), Edit(tmp/*/code-audit_*.md)
argument-hint: "[範囲（任意。省略時は全体・差分・パスから質問する。例: --diff、src lib）] [--urls（任意。省略時はブラウザで確かめない。付けると、カンマ区切りで渡した URL のサーバーで指摘を確かめ、通信・表示の速さ・メモリ・コンソールを測る。例: --urls http://localhost:3000,https://stg.example.com）] [--verify（任意。省略時は範囲を監査する。付けると、前回検証しなかった候補の JSON だけを検証する。例: --verify tmp/main/code-audit_20260101_120000_unverified.json）] [--recheck（任意。省略時は前回の指摘を確かめない。付けると、--diff と一緒に渡した前回のレポートの指摘が直ったかも確かめる。例: --diff --recheck tmp/main/code-audit_20260101_120000.md）]"
---

# コード監査（code-audit）

コードからシステムの地図を作り、機能ごとにケースを洗い出して、`viewpoints.md` の観点（バグ・考慮漏れ・レイアウト耐性など）で監査する。脆弱性（claude-security）、設計思想・規約への適合（`harness-audit`）、ブラウザごとの差（Chrome を前提にするため）は扱わない。

仕様や構成の文書を意図した振る舞いとして読むため、先に `/aidd:harness-audit` で文書の食い違いを直してから使うと、結果が確かになる。

- 外へ書き込むもの：`tmp/<ブランチ名>/code-audit_<yyyymmdd_hhmmss>.md` のレポート（Workflow が書き、手順 7 で書き足す）と、同じ名前の `_groups.md`（原因の束）・`_unverified.json`（検証しなかった候補）。ファイルは直さない。コードやテストは実行しない。`--urls` のときは、ブラウザでページを開いて読み、通信・表示の速さ・メモリ・コンソールを測る。手元のサーバーでは画面を操作する（データを書き換えることがある）
- 人がすること：見込みを見て、続けるかを選ぶ。`--urls` のときは、確かめるものを選び、要ればログインする。レポートの指摘を読み、直すかを決める

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/references/tmp-ignore.md` | 手順 1 の前に、`tmp/` の除外を確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/references/workflow-unavailable.md` | 手順 1・6 で Workflow が使えないとき |
| `${CLAUDE_PLUGIN_ROOT}/references/audit-scope.md` | 手順 2・3 で、範囲と対象を決めるとき・差分が使えないとき |
| `${CLAUDE_PLUGIN_ROOT}/references/base-branch.md` | 手順 3 で、差分のマージ先を決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/viewpoints.md` | 手順 6 で Workflow を呼ぶとき（本文を渡す）。何を見るかを説明するとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/run-args.md` | 手順 6 で `args` を作るとき。`--verify`・`--recheck` のファイルを確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/estimate.md` | 手順 4・5 で、見込みを出し、続けるかを聞くとき |
| `${CLAUDE_PLUGIN_ROOT}/workflows/code-audit-run.js` | 手順 4・5 で見込みを出すとき（監査の本体） |
| `${CLAUDE_PLUGIN_ROOT}/references/audit-usage.md` | 手順 4〜8 で利用上限を扱うとき |
| `${CLAUDE_PLUGIN_ROOT}/scripts/rate-limit-watch.js` | 手順 4・6 の監視のスクリプト |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/browser-check.md` | 手順 1・5・7 で、`--urls` の接続を確かめ、ブラウザで指摘を確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/browser-metrics.md` | 手順 7 で、`pages` を測って基準と比べるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/result-report.md` | 手順 8 で、伝えることを決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/errors.md` | 手順 8 で、`stopped` か止まった段があったとき。戻り値の前に Workflow が止まったとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/pr-review-coverage.md` | `pr-review` の観点を足す・直すとき（保守） |
| `${CLAUDE_PLUGIN_ROOT}/references/ask-no-answer.md` | 質問に回答が無いまま返ったとき |

## 想定している引数

`$ARGUMENTS` は、監査の範囲。`--diff` なら差分、パス（空白区切り。ディレクトリかファイル）ならパス、空なら質問で選ぶ。`--diff` とパスが混ざっていたら、選び直してもらう（`audit-scope.md`）。`--urls <URL>,<URL>,…`（カンマ区切り）は範囲と一緒に指定できる。`--verify <JSON>` は、前回の `_unverified.json` の候補だけを検証する。範囲とは一緒に使えないため、混ざっていたら、どちらにするかを聞く。`--verify` と `--urls` を一緒に使うと、指摘は確かめるが、`pages` が空のため通信などは測らない。手順 8 でそのことを伝える。`--recheck <レポート>` は `--diff` と一緒にだけ使い、`--diff` が無ければ付け方を示して聞く。無いパスと、ここに無い指定（`--url` を含む）は使わず、使える指定を示して聞く。

## 出力先

Workflow が `tmp/<ブランチ名>/code-audit_<yyyymmdd_hhmmss>.md` にレポートを、指摘があれば原因の束を同じ名前の `_groups.md` に書き、検証しなかった候補と検証が止まった候補を `_unverified.json` に残す。分けて書いた断片は `tmp/<ブランチ名>/work/code-audit/` に残る。ブランチ名の `/` は `-` に置き換える（規約は `aidd` の `README.md` の「ブランチ名の `/` は `-` に置き換える」）。

手順 1 の前に、`tmp-ignore.md` で `tmp/` の除外を確かめる。

## 手順

### 1. Workflow とブラウザが使えるかを確かめる

`Workflow` ツールが使えるツールの中に無ければ（遅延読み込みのツールは `ToolSearch` で探す）、`workflow-unavailable.md` に従って終わる。範囲と見込みを決めた後で使えないと分かるのを避けるため。

`--urls` があれば、`browser-check.md` の「接続を確かめる」に従う。Workflow の後でつながらないと分かるのを避けるため。

### 2. 範囲を決める

`audit-scope.md` の「範囲の種類」で、全体・差分・パスのどれかに決める。`--verify` のときは、手順 2・3 の代わりに、`run-args.md` で JSON を確かめる。`--recheck` のレポートも、同じファイルで確かめる。

### 3. 対象を列挙する

`audit-scope.md` の「対象を列挙する」で、追跡中のテキストファイルを列挙する。差分なら、同じファイルの「差分の対象を決める」で、マージ先と比べて変えたファイルに絞る。

### 4. 見込みを出す

`estimate.md` で見込みを数えて示し、`audit-usage.md` の「見込みに添えること」で利用上限の案内を添える。一度の実行で 5 時間枠を使い切ることがあるため。

### 5. 続けるかを聞く

`estimate.md` の「続けるかを聞く」の選択肢で、`AskUserQuestion` で選んでもらう。Workflow からは利用者に質問できないため、このスキルで聞く。

### 6. Workflow を呼ぶ

`viewpoints.md` を Read し、`run-args.md` の形で `args` を作る。Workflow ツールで、`name` に `aidd:code-audit-run` と `args` を渡して呼ぶ。

- 名前で呼べなければ、`scriptPath` に `${CLAUDE_PLUGIN_ROOT}/workflows/code-audit-run.js` を渡す。どちらでも呼べなければ、`workflow-unavailable.md` に従う
- 呼んだら実行の ID を控え、`audit-usage.md` の「監視」に従う。監視で止めたら手順 8 へ
- 戻り値の前に止まったら、呼び直さず `errors.md` で再開する

### 7. ブラウザで確かめる

`--urls` があれば、`browser-check.md` の「確かめる条件」を見る。当たれば、戻り値の `browserChecks` を確かめ、`pages` を `browser-metrics.md` で測って、レポートに書き足す。ほかは手順 8 へ進む。

### 8. 報告する

Workflow の戻り値から、`result-report.md` の項目を伝えて終わる。戻り値に `stopped` があれば、`errors.md` に従う。

## 禁止事項

- ❌ 見込みを示して聞かずに、Workflow を呼ぶ
- ❌ 利用者に伝えずに、対象を減らす
- ❌ 範囲を絞ったのに、範囲の外に不具合が無かったと伝える
- ❌ 監査の結果を受けて、対象のファイルを直す。コードやテストを実行する
- ❌ 手元の外の URL（API が手元の外につながるものを含む）で、送信・削除・更新の操作をする。ログインの情報を入力する。ブラウザの保存領域を読む（P1）

## 保守

- 監査の本体は Workflow の `code-audit-run` で、このスキルはその入口になる。範囲の決め方は `harness-audit` と共有する
- `pr-review` の観点を足したら、`viewpoints.md` と `code-audit-run.js` の `VIEWPOINTS` もそろえる。対応は `pr-review-coverage.md` に書く
- 手順 6 の実行の前に、Workflow の許可プロンプトが出る。`allowed-tools` に `Workflow` を入れていないため
- `allowed-tools` の `Bash` は `harness-audit` と同じ読み取り。`git diff`・`git fetch` を入れない理由も同じ（P1）
- 監視の `rate-limit-watch.js` の実行と `TaskStop` は、`allowed-tools` に入れない（P1）。`Bash(node:*)` はどのスクリプトも通し、`TaskStop` は止めるタスクを絞れないため
- ブラウザでの確認は、Workflow ではなくこのスキルで行う。ブラウザは 1 つで、並行して動くエージェントでは操作がぶつかるため。Claude in Chrome のツールは `allowed-tools` に入れず、許可プロンプトを通す
