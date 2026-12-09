---
name: code-audit
description: コードからシステム全体を把握し、機能ごとに起こりうるケースを洗い出して、バグ・考慮漏れ・仕様や構成との食い違い・不要なコード・非効率・設計の整理・コメントと実装の食い違いを、全体・差分（今のブランチの変更）・パス（ディレクトリかファイル）から範囲を選んで監査する。実行前にトークンを多く使うことと、対象の件数・総量・エージェント数の見込みを示して続けるかを聞き、Workflow（code-audit-run）で各候補を敵対的に検証して tmp/<ブランチ名>/code-audit_<yyyymmdd_hhmmss>.md に出力する。コードやテストは実行しない。リリース前の点検や、大きな変更の後に、システムそのものの不具合を全体から探すときに使用する
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, AskUserQuestion, Bash(git branch --show-current), Bash(git check-ignore:*), Bash(gh pr view:*), Edit(tmp/*/code-audit_*.md)
argument-hint: "[範囲（任意。省略時は全体・差分・パスから質問する。例: --diff、src lib）] [--url（任意。省略時はブラウザで確かめない。付けると、渡した URL のサーバーで指摘を確かめる。例: --url http://localhost:3000）] [--logs（任意。省略時はログを読まない。付けると、渡したログのファイルを承認の後に読ませる。例: --logs logs/app.log）]"
---

# コード監査（code-audit）

コードからシステムの地図を作り、機能ごとにケースを洗い出して、バグ・考慮漏れ・仕様や構成との食い違い・不要なコード・非効率・設計の整理・コメントと実装の食い違いを監査する。脆弱性（claude-security）と、設計思想・規約への適合（`harness-audit`）は扱わない。

仕様や構成の文書を意図した振る舞いとして読むため、先に `/aidd:harness-audit` で文書の食い違いを直してから使うと、結果が確かになる。

- 外へ書き込むもの：`tmp/<ブランチ名>/code-audit_<yyyymmdd_hhmmss>.md` のレポート（Workflow が書き、手順 7 で書き足す）。ファイルは直さない。コードやテストは実行しない。`--url` のときは、ブラウザでページを開いて読み、手元のサーバーでは画面を操作する（データを書き換えることがある）。`--logs` のときは、承認の後にログを読ませる
- 人がすること：見込みを見て、続けるかを選ぶ。`--url` のときは、確かめるものを選び、要ればログインする。`--logs` のときは、ログを読ませるかを選ぶ。レポートの指摘を読み、直すかを決める

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/references/tmp-ignore.md` | 手順 1 の前に、`tmp/` の除外を確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/references/workflow-unavailable.md` | 手順 1・6 で Workflow が使えないとき |
| `${CLAUDE_PLUGIN_ROOT}/references/audit-scope.md` | 手順 2・3 で、範囲と対象を決めるとき・差分が使えないとき |
| `${CLAUDE_PLUGIN_ROOT}/references/base-branch.md` | 手順 3 で、差分のマージ先を決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/viewpoints.md` | 手順 6 で Workflow を呼ぶとき（本文を渡す）。何を見るかを説明するとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/run-args.md` | 手順 6 で、Workflow に渡す `args` を作るとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/log-check.md` | 手順 3・5・8 で、`--logs` のログを並べ、承認を取り、結果を伝えるとき |
| `${CLAUDE_PLUGIN_ROOT}/workflows/code-audit-run.js` | 手順 4・5 で見込みを出すとき。監査の本体。モデルと effort は `MODELS`、束ね方は `BATCH`、検査しない文書は `DOC_EXT`、体数は `planned` の式と `AGENT_PLAN_LIMIT` が正典 |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/browser-check.md` | 手順 7 で、`--url` のサーバーをブラウザで確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/code-audit/errors.md` | 手順 8 で、戻り値に `stopped` か途中で止まった段があったとき |

## 想定している引数

`$ARGUMENTS` は、監査の範囲。`--diff` なら差分、パス（空白区切り。ディレクトリかファイル）ならパス、空なら質問で選ぶ。`--diff` とパスが混ざっていたら、選び直してもらう（`audit-scope.md`）。`--url <URL>` と `--logs <パス>`（ファイルかディレクトリ。繰り返せる）は範囲と一緒に指定できる。無いパスと、ここに無い指定は使わず、使える指定を示して聞く。

## 出力先

Workflow が `tmp/<ブランチ名>/code-audit_<yyyymmdd_hhmmss>.md` にレポートを書く。ブランチ名の `/` は `-` に置き換える（規約は `aidd` の `README.md` の「ブランチ名の `/` は `-` に置き換える」）。

手順 1 の前に、`tmp-ignore.md` で `tmp/` の除外を確かめる。

## 手順

### 1. Workflow とブラウザが使えるかを確かめる

`Workflow` ツールが使えるツールの中に無ければ（遅延読み込みのツールは `ToolSearch` で探す）、`workflow-unavailable.md` に従って終わる。範囲と見込みを決めた後で使えないと分かるのを避けるため。

`--url` があれば、`browser-check.md` の「接続を確かめる」に従う。Workflow の後でつながらないと分かるのを避けるため。

### 2. 範囲を決める

`audit-scope.md` の「範囲の種類」で、全体・差分・パスのどれかに決める。

### 3. 対象を列挙する

`audit-scope.md` の「対象を列挙する」で、追跡中のテキストファイルを列挙する。差分なら、同じファイルの「差分の対象を決める」で、マージ先と比べて変えたファイルに絞る。`--logs` があれば、`log-check.md` の「ログを列挙する」で、中身を読まずにログを並べる。

### 4. 見込みを出す

先に、トークンを多く使うことを伝える。多数のエージェントを動かすため、通常の会話より多く使い、プランの利用上限に数えられる。続けて、手順 3 の一覧から数える。トークン数は事前に分からないため。

- 範囲：全体・差分（比べた先）・パスのどれか。差分とパスは、全体の件数も添える
- 件数：検査するコードと、`DOC_EXT` に当たる文書の 2 つ。文書は検査せず、意図した振る舞いとして読むことを添える
- 総量：コードの行数と KB
- 束の数：コードを `BATCH` の決め方で数える
- エージェント数：`planned` の式で数える。検証は候補 1 件ごとに 1 体で、候補の数だけ増えることも添える
- モデルと effort：`MODELS` を読み、どの段をどのモデル・effort で動かすかを書く。段ごとに固定していることも添える
- `--url` のとき：手順 1 の接続の結果と、ブラウザでの確認は手順 7 で聞くことを書く
- `--logs` のとき：ログの件数と、読ませるかを手順 5 で聞くこと

### 5. 続けるかを聞く

見込みを示し、`AskUserQuestion` で選んでもらう。Workflow からは利用者に質問できないため、このスキルで聞く。選んだ範囲を一度に見るのが目的のため、「全部」を先頭に置き、ラベルに「(Recommended)」を付ける。

| 選択肢 | 次の動き |
| --- | --- |
| 全部（N 件） | 手順 3 の一覧のまま手順 6 へ |
| 範囲を選び直す | 手順 2 からやり直す。パスを選ぶときは、上位のディレクトリごとの件数を示す |
| 中止 | 何もせずに終わる |

- 検査するコードが 0 件なら、「全部」は出さない。Workflow 側でも止まる
- `planned` が `AGENT_PLAN_LIMIT` を超えそうなら、「全部」は出さない。Workflow 側でも止まる
- 手順 1 でつながらなければ、`browser-check.md` の「つながらないとき」に替える
- `--logs` があれば、`log-check.md` の「承認を取る」の問いを足す

### 6. Workflow を呼ぶ

`viewpoints.md` を Read し、`run-args.md` の形で `args` を作る。Workflow ツールで、`name` に `aidd:code-audit-run` と `args` を渡して呼ぶ。

- 名前で呼べなければ、`scriptPath` に `${CLAUDE_PLUGIN_ROOT}/workflows/code-audit-run.js` を渡す。どちらでも呼べなければ、`workflow-unavailable.md` に従う

### 7. ブラウザで確かめる

`--url` があり、手順 5 でブラウザなしを選ばず、戻り値に `stopped` も無ければ、`browser-check.md` に従い、戻り値の `browserChecks` と `pages` を確かめてレポートに書き足す。ほかは手順 8 へ進む。

### 8. 報告する

Workflow の戻り値から、次を伝えて終わる。戻り値に `stopped` があれば、`errors.md` に従う。

- レポートのパス。前後は、半角スペースか改行で区切る（規約は `aidd` の `README.md` の「出力先のパスは、前後を区切って伝える」）
- 範囲（差分なら比べた先と根拠）と、範囲の外は見ていないこと
- モデルと effort（戻り値の `models`）
- 検査したコードの数・洗い出したケースの数・候補の数・検証で落とした数・確定した指摘の数（うち要確認）
- 検証していない候補（`unverified`）と、途中で止まった段（`failed`・`notInspected`）が 0 でなければ、`errors.md` に従う
- `file` が `null` なら、レポートを書けなかったことを伝え、上の件数を戻り値から伝える
- `--url` のときは、URL の種類（手元・手元の外）と、確かめた件数・再現した件数・確かめなかった件数と理由
- `--logs` のときは、`log-check.md` の「結果を伝える」に従う

## 禁止事項

- ❌ 見込みを示して聞かずに、Workflow を呼ぶ
- ❌ 利用者に伝えずに、対象を減らす
- ❌ 範囲を絞ったのに、範囲の外に不具合が無かったと伝える
- ❌ 監査の結果を受けて、対象のファイルを直す。コードやテストを実行する
- ❌ 手元の外の URL で、送信・削除・更新の操作をする。ログインの情報を入力する。ブラウザの保存領域を読む（P1）
- ❌ 手順 5 の承認の前に、ログを Read・Grep する。承認の無いログを Workflow に渡す

## 保守

- 監査の本体は Workflow の `code-audit-run` で、このスキルはその入口になる。範囲の決め方は `harness-audit` と共有する
- 手順 6 の実行の前に、Workflow の許可プロンプトが出る。`allowed-tools` に `Workflow` を入れていないため
- `allowed-tools` の `Bash` は `harness-audit` と同じ読み取り。`git diff`・`git fetch` を入れない理由も同じ（P1）
- ブラウザでの確認は、Workflow ではなくこのスキルで行う。ブラウザは 1 つで、並行して動くエージェントでは操作がぶつかるため。Claude in Chrome のツールは `allowed-tools` に入れず、許可プロンプトを通す
