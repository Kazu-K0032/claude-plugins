---
name: init-repo
description: リポジトリに Claude Code のハーネス設定（.claude/settings.json・hooks・rules）と GitHub の定型ファイル（.github/）、エディタ設定（.vscode/）・スペルチェックの設定（cspell.json）・Lint と整形のツールの定義（lefthook.yml）・.gitignore・.gitattributes、CLAUDE.md / README.md の骨組みを導入する。新しいリポジトリを立ち上げる時、または既存リポジトリへ規約一式を後から入れる時に使用する
disable-model-invocation: true
allowed-tools: Read, Glob, Bash(git rev-parse:*), Bash(git status:*), Bash(diff:*), Bash(gh issue view:*), Bash(gh pr view:*), Bash(bash --version), Bash(jq --version), Bash(yarn --version)
argument-hint: "[--needed-only（任意。省略時はテンプレート全体。付けると要るものだけ）] [--keep-existing（任意。省略時は既存ファイルを 1 件ずつ聞く。付けると置き換えない）] [範囲・ツール・導入時の問いへの答え（任意。省略時はツールを既存の設定から探し、無ければ聞く。環境などは聞く。例: .github だけ / 整形は oxfmt / pnpm を使う）]"
---

# リポジトリ初期セットアップ（init-repo）

同梱テンプレート（`${CLAUDE_PLUGIN_ROOT}/skills/init-repo/files/`）を実行中のリポジトリのルートへコピーし、エディタ設定・Lint と整形のツール・スペルチェックの除外語をプロジェクトに合わせる。**既存ファイルは承認なしに上書きしない**。

- 外へ書き込むもの：リポジトリのルートへのテンプレートのコピーと、承認を得たマージ・追記（`CLAUDE.md`・`README.md`・`.gitignore`・`.gitattributes`・`.vscode/`・`cspell.json`・`lefthook.yml` など）。承認を得て前の版の残り物を外す書き込み（`.claude/settings.json`・`docs/README.md`・`CLAUDE.md`。ファイルの削除は人）。手順 2 の答えに合わせたコピー後の書き換え（`docs/` の参照・`test-strategy.md`・`pr-checks.yml`・`github-actions.md`）。Claude が入れると選ばれたときは、ツールの導入（`package.json`・`node_modules`、または OS のパッケージ管理）
- 人がすること：導入計画と書き込みの承認、`DIFF` の扱いの選択、ツールを自分で入れるかの選択、コミット、導入後の作業（手順 6）。フックは `jq` を使い、無いとガードは止める側に倒れる（`README.md` の「前提と制約」）。編集後の Lint・整形は lefthook で動かし（最低の版は `README.md` の「前提と制約」）、無いとフックは何もしない

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/references/install-flow.md` | 手順 1〜4 で、状態の確認・計画の提示・コピー・衝突の片付けをするとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/init-repo/template-inventory.md` | 引数で範囲を絞るとき・同じ役割の既存物を探すとき・手順 2 で入れないものを決めるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/init-repo/merge-policy.md` | 手順 1 で前の版の残り物と突き合わせるとき・手順 4 で `DIFF` のファイルがあるとき（選択肢を示す前から）・既存の `CLAUDE.md` があるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/init-repo/setup-questions.md` | 手順 2 で導入時の問いを聞くとき・手順 3 で答えを当てるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/init-repo/tooling.md` | 手順 2 でツールの入れ方を示すとき・手順 5 |
| `${CLAUDE_PLUGIN_ROOT}/skills/init-repo/after-install.md` | 手順 6 |
| `${CLAUDE_PLUGIN_ROOT}/skills/init-repo/next-skills.md` | 手順 7 |
| `${CLAUDE_PLUGIN_ROOT}/skills/init-repo/README.md` | 収録物・除外したもの・導入後の調整を確かめるとき。手順 6 で、lefthook の最低の版を伝えるとき |
| `${CLAUDE_PLUGIN_ROOT}/references/markdown.md` | Markdown を書く・直すとき。その規約に従う |
| `${CLAUDE_PLUGIN_ROOT}/references/ask-no-answer.md` | 質問に回答が無いまま返ったとき |

## 想定している引数

引数は「どのファイルを入れるか」の指定として読む。省略時はテンプレート全体が対象。範囲・既存物・ツールの指定を組み合わせられる（例：`--needed-only --keep-existing`）。迷う指定は、対象ファイルの一覧を見せて確かめる。表に無い指定は補足として、手順 2 の計画に、どう読んだかを書く。知らない `--` のオプションは、推測せずに聞く。

| 種類 | 引数の例 | 扱い |
| --- | --- | --- |
| 範囲：パス指定 | `.github だけ` / `.claude/hooks を除く` / `.vscode と .gitignore` | 指定のパス配下だけ、または指定のパス配下以外 |
| 範囲：必要性の判定 | `--needed-only`（「必要なものだけ」なども同じ） | `template-inventory.md` の「入れる条件」を満たすファイルだけ |
| 範囲：要件からの逆算 | `docs/spec.md の要件を満たす最小限` / `<URL> の要求を満たすものは最低限入れて` | 参照先の要件を満たすのに要るファイルだけ（`template-inventory.md` の「要件から逆算する」） |
| 既存物 | （指定なし） | `DIFF` は手順 4 で 1 件ずつ選んでもらう |
| 既存物 | `--keep-existing`（「既存は置き換えない」なども同じ） | `DIFF` はすべて据え置き、手順 4 を飛ばす。同じ役割の既存物があるテンプレートも外す（`template-inventory.md`） |
| 既存物 | `README は据え置き` | 指定のファイルだけ据え置き（`DIFF` でもマージしない） |
| ツール | `整形は oxfmt` | Lint・整形に使うツール。手順 5 で使う |
| 導入時の問い | `環境は Windows と macOS` / `pnpm を使う` / `テストはトロフィー` | `setup-questions.md` の問いへの答え。その問いは聞かない |

## 手順

### 1. 現状を確かめる

`install-flow.md` の「状態を確かめる」に従い、`--skill init-repo --check` で各ファイルの状態を見る。範囲を絞る引数があれば、結果から対象ファイルの相対パスを確定する。続けて、`merge-policy.md` の「前の版で配り、今は配らないもの」の一覧と、`Read`・`Glob` で突き合わせる。`--check` は今のテンプレートにあるファイルしか見ないため。

### 2. 導入計画を示して承認を得る（必須）

`install-flow.md` の「導入計画を示す」に従って示し、承認を得る。

- 範囲を絞った場合（必要性の判定・要件からの逆算・同じ役割の既存物による除外）は、全テンプレートについて「入れる / 入れない」と**その理由**を表で示す。要件からの逆算では、要件とファイルの対応表と「テンプレートに無い」要件も示す
- `CLAUDE.md` / `README.md` が既にあれば、ほぼ確実に `DIFF` になる。**テンプレートで上書きすると既存の記述が失われる**ことを明示してから承認を求める
- `NEW` でも入れないもの（ほかの commitlint の設定・lefthook の別名の設定があるとき）を、`template-inventory.md` の「NEW でも入れないもの」で決める
- 手順 1 で見つけた前の版の残り物を、外す案と一緒に示す。`--keep-existing` や範囲の指定があっても示す
- `setup-questions.md` の問い（環境・`docs/` のフォルダ・テスト戦略・パッケージマネージャー・ドラフトでの検査）を聞く
- lefthook と入れ方（`tooling.md` の「ツールを入れる」）を示し、「自分で入れる / Claude が入れる」を選んでもらう。手順 5 で決めるツールにも、同じ選択を当てる

### 3. コピーする

`install-flow.md` の「コピーする」に従う。範囲を絞った場合・手順 2 で入れないものを決めた場合・利用者が一部だけを希望した場合は、`--only` に `NEW` のファイルだけを並べる。`DIFF` のファイルは手順 4 で扱う。雛形だけ・フォルダごとに外したときの後始末は、`template-inventory.md` の「依存関係」に従う。手順 2 の答えは、`setup-questions.md` に従って当てる。

### 4. 衝突したファイルを片付ける

`install-flow.md` の「衝突したファイルを片付ける」に従い、`DIFF` の扱いを 1 件ずつ選んでもらう。マージは `merge-policy.md` の方針で行う。`--keep-existing` でこの手順を飛ばすときも、`.gitignore` の不足行の追記と、手順 2 で示した前の版の残り物を外すことは提案する。

### 5. エディタ設定・Lint と整形のツール・スペルチェックの除外語を調整する

`.vscode/`・`cspell.json`・`lefthook.yml` を入れた（または既にある）場合は、`tooling.md` に従って中身を提案する。どれも**一覧を見せて承認を得てから**書き込む。手順 2 で「Claude が入れる」が選ばれていれば、書き込んだ後に `tooling.md` の「ツールを入れる」に従って入れ、編集後の Lint が動くかを確かめる。

### 6. 導入後にやることを伝える

`after-install.md` の残作業を示す。最後に、手順 2 と同じテンプレートのリンクを添える。

### 7. 続けて使うスキルを聞く

言語・インフラの構成と規約は技術スタック別のスキルが入れるため、`next-skills.md` に従って続けて使うスキルを聞き、選ばれたコマンドを示す。Claude は実行しない。引数がパス指定（`.github だけ` など）のときは、土台の一部を足す実行のため、聞かずに終える。

## 禁止事項

- `--only` の明示指定なしに既存ファイルを上書きしない
- テンプレートに含まれないディレクトリを承認なしに作らない（README の本文を `docs/` 配下へ移す場合も、移動先を承認してもらってから作る）
- コピー結果をコミットしない（コミットは人が行う）
- lefthook を入れるときに、スクリプトを止める指定（`--ignore-scripts` など）を外さない（`.git/hooks` が書き換わる）

## 保守

- 手順 7 と `next-skills.md` に、スキルの一覧を書かない。スキルが増えても古くならないようにするため
- `allowed-tools` の `gh issue view`・`gh pr view` は、要件からの逆算で Issue・PR を読むためのもの
- lefthook の最低の版は、`README.md` の「前提と制約」だけに書く。ほかの文書には書かず、README を指す
- cspell の版は、`files/.github/workflows/pr-checks.yml` と `tooling.md` のコマンドの 2 か所に書く。コマンドに版が要るため、上げるときは両方をそろえる

$ARGUMENTS
