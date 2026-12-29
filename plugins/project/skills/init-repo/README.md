# init-repo

新しいリポジトリへ「Claude Code のハーネス設定（`.claude/`）＋ GitHub の定型ファイル（`.github/`）＋ エディタ設定（`.vscode/`）・スペルチェックの設定（`cspell.json`）・Lint と整形のツールの定義（`lefthook.yml`）・`.gitignore`・`.gitattributes` ＋ ドキュメントの骨組み」を一括で持ち込む Skill。実案件リポジトリの構成から、プロジェクト固有の要素を取り除いて汎用化したもの。

`files/` の中身がそのまま導入先リポジトリのルートに置かれる（`.sh` は改行を LF にして置かれる）。

## 目次

- [使い方](#使い方)
- [収録物](#収録物)
- [前提と制約](#前提と制約)
- [除外したもの](#除外したもの)
- [なぜ Skill として配るのか](#なぜ-skill-として配るのか)

## 使い方

導入先のリポジトリのルートで Claude Code を開き、次を実行する。

```text
/project:init-repo
```

衝突状況と前の版の残り物の確認 → 計画の提示（想定する環境・入れる `docs/` のフォルダ・テスト戦略・ドラフトの PR で検査を動かすかと、Lint と整形のツールを自分で入れるか Claude が入れるかも聞く。パッケージマネージャーは、手がかりから判定できないときだけ聞く） → 承認 → コピー（選んだ答えに合わせて、入れないフォルダの参照を外し、テストの層の表を差し替え、`pr-checks.yml` の `types` と `if` を書き換える） → エディタ設定・Lint と整形のツール・スペルチェックの除外語の調整（Claude が入れると選んだら、ツールを入れて動くかを確かめる） → 続けて使う技術スタック別の Skill の確認、の順に進む。引数で範囲と既存ファイルの扱いを指定できる。

| 引数の例 | 動き |
| --- | --- |
| `.github だけ` / `.claude/hooks を除く` | 指定したパスで絞る |
| `--needed-only`（「必要なものだけ」なども同じ） | プロジェクトの構成から、要るテンプレートだけを選ぶ |
| `--keep-existing`（「既存は置き換えない」なども同じ） | 既存ファイルを置き換えず、パスが違っても同じ役割のものがあればそのテンプレートは入れない。`.gitignore` の不足行の追記と、前の版の残り物を外す案は示す |
| `docs/spec.md の要件を満たす最小限` / `<URL> の要求を満たすものは最低限` | 参照先の要件を読み、満たすのに要るテンプレートだけを入れる |
| `環境は Windows と macOS` / `pnpm を使う` / `テストはトロフィー` | 導入時の問い（[setup-questions.md](setup-questions.md)）に先に答える。その問いは聞かない |

判定の基準（各テンプレートの役割・入れる条件・依存関係）は [template-inventory.md](template-inventory.md) にある。既存ファイルは承認なしに上書きされない。手順の詳細は [SKILL.md](SKILL.md) を参照。

Claude を介さず手で入れる場合は、スクリプトを直接叩いてもよい（リポジトリのルートで実行する）。

```bash
bash <plugin>/scripts/install.sh --skill init-repo --check  # 状態確認だけ
bash <plugin>/scripts/install.sh --skill init-repo --apply  # 未存在のファイルだけコピー
```

## 収録物

| パス | 内容 | 導入後の調整 |
| --- | --- | --- |
| `files/.claude/settings.json` | 権限（秘匿ファイル・コミット / push（`aidd:commit` の一括コミットのスクリプトの実行を含む）・削除・権限の変更・深刻な外部操作の deny と、`*.example` の allow）・フックの設定と、Python のキャッシュを作らない環境変数（`PYTHONDONTWRITEBYTECODE`） | 秘匿ファイルの deny パスをプロジェクトに合わせる |
| `files/.claude/hooks/guard-destructive.sh` | 破壊的コマンドを検出して承認へエスカレーションする PreToolUse フック | `patterns` にプロジェクト固有の破壊的操作を追記する |
| `files/.claude/hooks/post-edit-lint.sh` | 編集後に `lefthook.yml` の Lint・整形を動かし、失敗した結果を Claude へ返す PostToolUse フック（非ブロッキング） | 検査の対象を絞るときは冒頭の `TARGET_PREFIX` を直す |
| `files/.claude/rules/comment.md` | インラインコメントの規約（なぜを書く・読み手を選ばない言葉）。言語を問わないため、常に読み込まれる | そのまま使える |
| `files/.claude/rules/env.md` | 環境変数と `*.example` の追従ルール | 変数の種類と追記先の表 |
| `files/.claude/rules/github-actions.md` | ワークフローの実装ルール（最小権限・SHA 固定・インジェクション対策・保護ブランチとトリガーの一致） | そのまま使える |
| `files/.claude/rules/adr.md` | 判断の前に ADR の一覧を見て、新しい判断を ADR に残すか聞く規約 | ADR の置き場所が `docs/adr/` でなければパスを直す |
| `files/.claude/rules/readme.md` | README を案内板として運用するための規約 | README の種別表 |
| `files/.claude/rules/permissions.md` | Claude に任せる操作と人が行う操作の線引きと、deny・フックを変えるときの規約。`settings.json`・フックを開いたときに読み込まれる | deny やフックの方針を変えたら表を合わせる |
| `files/.claude/rules/branch.md` | ブランチ名を `issues/<Issue番号>-<説明>` にし、スキルの引数などに要る Issue 番号をブランチ名から取る規約 | 名前の形が違うリポジトリでは書き換える |
| `files/.claude/rules/tmp-output.md` | `tmp/<ブランチ名>/` の置き方の規約。スキルの出力と、Claude の作業ファイル（`work/<目的>/`）を分け、Python は `-B` で実行する | そのまま使える |
| `files/.claude/rules/ai-docs.md` | `SKILL.md`・規約・`CLAUDE.md` など AI が読む文書を、人も読み切れる形で書く規約（`SKILL.md`・規約の骨組み・本筋と細部を分ける・本文 5,000 文字以内） | そのまま使える |
| `files/.github/ISSUE_TEMPLATE/` | Issue フォーム（機能要求 / 不具合 / 文書 / リファクタ / リリース / 調査 / その他 / AIDD 振り返り）。タイトルは `【Bug】` などの分類で始まり、分類に合うラベルが付く。先頭に、概要の上限（300 文字）と詳しく書く欄を示す | `config.yml` の検証環境リンク、`release.yml` の事前確認とリリース手順（デプロイの方式に合わせる。[after-install.md](after-install.md)） |
| `files/.github/PULL_REQUEST_TEMPLATE.md` | PR テンプレート（AI 有無で分けたチェックリスト）。概要の上限（300 文字）をコメントで示す | ローカル確認 URL・チェック項目 |
| `files/.github/dependabot.yml` | GitHub Actions の依存更新（月次・1 PR にまとめる・公開から 7 日たった版だけ） | そのまま使える |
| `files/.github/labels.yml` | ラベル定義（`sync-labels.yml` が GitHub へ同期） | ラベルの追加・削除 |
| `files/.github/workflows/label-pr-by-title.yml` | PR のタイトルの `【Bug】` などの分類（前の書式の `[Bug]` も）から、分類のラベルを付け直す（`pull_request` で動かし、fork の PR は飛ばす。分類で始まらないタイトルでは何もせず、無いラベルは作らない） | 分類やラベルの名前を変えたら、`case` と `managed` を合わせる |
| `files/.github/workflows/pr-checks.yml` | PR 差分のシークレットスキャン（gitleaks）、リポジトリ全体のスペルチェック（cspell）、ワークフローの検査（zizmor と `check-workflows.sh`。`github-actions.md` の【必須】を確かめる）。導入時に、ドラフトの PR で検査を動かすかを聞き、動かさないなら `types` と各ジョブの `if` を書き換える（[setup-questions.md](setup-questions.md)） | `branches`（既定は `main`）を保護ブランチに合わせる。既存の `pr-checks.yml` は書き換えないため、ドラフトでの動かし方を変えるときは、`setup-questions.md` の書き換えを手で当てる |
| `files/.github/scripts/check-workflows.sh` | ワークフローのトップレベルの `permissions: {}` と、全ジョブの `timeout-minutes` を確かめる（zizmor が見ない【必須】。`pr-checks.yml` が呼ぶ） | そのまま使える |
| `files/.github/workflows/sync-labels.yml` | `labels.yml` を GitHub のラベルへ同期（`labels.yml` に無いラベルは消さない） | 消したいときは、`labels.yml` をそろえてから `skip-delete` を `false` にする |
| `files/.vscode/extensions.json` | VS Code の推奨拡張機能（markdownlint・スペルチェック・GitHub Actions・YAML） | 技術スタックに合わせて追加する（Skill が提案する） |
| `files/.vscode/settings.json` | 保存時の整形（末尾改行・行末空白の削除・LF） | そのまま使える |
| `files/docs/adr/` | ADR の一覧（`README.md`。`CLAUDE.md` が読み込む。表の見出しだけ）と、ADR の雛形（`YYYY-MM-DD-判断の対象.template.md`。`/aidd:adr` の簡易の形） | 最初の ADR を作ったら、雛形の削除を提案する |
| `files/docs/README.md` | ドキュメントの案内板（サブディレクトリの振り分け表と、雛形から実物を作る手順） | 使わない行の削除・サブディレクトリ作成時のリンク追加 |
| `files/docs/specs/` | 要件の案内板と、要件定義書の雛形（`specifications.template.md`。機能要件・非機能要件・制約） | 雛形から実物（`specifications.md`）を作り、雛形の削除を提案する |
| `files/docs/architecture/` | 構成の案内板と、アーキテクチャ概要の雛形（`architecture.template.md`）、構成図の雛形（`architecture.template.drawio` と、draw.io で書き出した `architecture.template.png`。AWS を例にしている） | 雛形から実物を作る。構成図は実際の構成に描き直して PNG を書き出し、雛形の削除を提案する |
| `files/docs/strategies/README.md` | 開発・テストの方針の案内板 | 文書を足したら表に行を足す |
| `files/docs/strategies/ai-driven-development.md` | AI 駆動開発の戦略（AI・機械・人の分担と振り分け方、文書で AI の向かう先をそろえる方法）。ハーネスの考え方そのもの | そのまま使える（変えるときは ADR を残す） |
| `files/docs/strategies/development.md` | 開発の流れ（1 つの変更を進める順と担い手、aidd のスキルとの対応） | 「このプロジェクトでの決まり」の `TODO:` |
| `files/docs/strategies/test-strategy.md` | テスト戦略の雛形（目的・テストの層・機械と人の分担・いつ動かすか・AI が書いたテストの扱い・テストデータと環境・完了の基準）。導入時にテスト戦略（ピラミッド・トロフィー・ハニカム）を選ぶと、Skill が「テストの層」の表を差し替える | `TODO:` 行を実態に書き換える |
| `files/CLAUDE.md` | Claude Code 向けガイドの骨組み（禁止事項・手順ルール・SSOT 一覧・ディレクトリ） | `TODO:` 行を実態に書き換える |
| `files/README.md` | README の骨組み（案内板。文書は `docs/README.md` だけを案内する） | `TODO:` 行を実態に書き換える |
| `files/commitlint.config.mjs` | Conventional Commits の検証設定（日本語の件名前提） | 許可する type |
| `files/lefthook.yml` | Lint・整形のツールの定義（`claude-edit`。`post-edit-lint.sh` が使う）と、人のコミットで commitlint を動かす `commit-msg`。`pre-commit`・`pre-push` は書き方の例だけ | 使うツールを `claude-edit` に足す（Skill が既存の設定を探して提案する）。人のコミット・push にも検査をかけるなら、例を見て `pre-commit`・`pre-push` を足す |
| `files/cspell.json` | スペルチェックの設定と除外語（VS Code の拡張機能と `pr-checks.yml` が共有する。テンプレート自身が使う語は登録済み） | プロジェクトの固有名詞を `words` に入れる（Skill が候補を出す） |
| `files/.gitignore` | Claude Code の作業ファイル（`tmp.md`・`tmp/`）・個人設定・秘匿ファイル・OS のファイルの除外 | 言語・ビルド成果物の除外を追記する |
| `files/.gitattributes` | シェルスクリプト（`*.sh`）の改行を LF に固定する。Windows の `core.autocrlf=true` で checkout しても、フックが CRLF になって Linux の bash で動かなくなるのを防ぐ | 整形のツールが LF を求めるなら、その拡張子の行を足す（Skill が提案する） |

## 前提と制約

- フックは `bash` と [`jq`](https://jqlang.org/) を使い、PowerShell 版は配らない（#273）。`bash` が無い環境ではフックが動かない。Windows の Claude Code は、Git Bash が無いとフックを PowerShell で動かすため（[フック](https://code.claude.com/docs/en/hooks) の `shell`）、`bash .claude/hooks/...` が起動できない。Skill は導入時に想定する環境を聞き、要る道具（Windows では Git for Windows と jq）を計画に示す。`jq` が無いときは、ガードは止める側に倒れる（`guard-destructive.sh` は当たったコマンドを承認に回し、`guard-clasp.sh`・`guard-terraform.sh` は当たったコマンドを止める）。フックが 2 以外の終了コードで失敗すると、Claude Code は操作をそのまま進めるため。`onFailure: "block"` は使わない。フックが起動できない環境（Git Bash の無い Windows）で、すべてのコマンドが止まるため
- PreToolUse のフックの `matcher` は `Bash|PowerShell|Monitor` にする。`Monitor`（コマンドを裏で動かし続けるツール）も Bash と同じシェルで動くため。deny の `Bash(...)` の規則は `Monitor` にも効くが、フックは `matcher` に無いツールでは動かない
- 編集後の Lint・整形は [lefthook](https://lefthook.dev/)（1.6.11 以降）を使う。lefthook が無いか、`lefthook.yml` に `claude-edit` が無いときは、フックは何もしない。`lefthook run` は既定で `.git/` の下を書き換えるため、フックは `--no-auto-install` を付けて呼ぶ
- Claude が npm・pnpm で lefthook を入れるときは `--ignore-scripts` を、Yarn 2 以降では `--mode=skip-build` を付ける。npm のパッケージは、入れたときに `lefthook install` を動かして `.git/hooks` を書き換えるため（[P1](../../../../docs/policies/p01-operation-boundary.md)）。Yarn 1 は、スクリプトを止めて入れられるかを文書で確かめられないため、lefthook は人が入れる。Yarn の PnP は `node_modules` を作らず、フックが lefthook を見つけられないため、lefthook は OS のパッケージ管理で入れる（[tooling.md](tooling.md) の「ツールを入れる」）。人のコミットにも検査をかけるときは、人が `lefthook install` を実行する
- `settings.json` の `permissions.deny` は、ルールの形に当たるコマンドしか止めない。`git -C`・`git -c` を付けたコミット・push と、`gh api` でのマージと DELETE は個別に止めている。ラッパースクリプト経由の実行は止まらない。`aidd:commit` が書く一括コミットのスクリプトだけは、案内と同じ形（`bash tmp/*/commit/*`・`sh tmp/*/commit/*`）を止めている。実行するのは人のため
- `attribution` を空文字にしているため、コミットメッセージと PR 本文に Claude の署名行が付かない。署名を残したい場合はこのキーごと削除する
- `permissions.allow` で `*.example`（`.env.example` 等）の読み書きを明示的に許可している。秘匿ファイルの deny は実体（`.env` 等）だけを対象にしており、example は含まない。書き込みの許可は `Edit()` で書く（`Write()` のパス規則は権限判定に使われない）
- `permissions.defaultMode` とモデルは指定していない。ユーザー設定または `/config` の値が使われる
- deny は、コミット・push・削除・権限の変更と、間違えたときに深刻な外部操作（マージ・承認・リリース・ワークフローの実行など）を塞いでいる。線引きは [P1](../../../../docs/policies/p01-operation-boundary.md)。利用先には、線引きと理由を `.claude/rules/permissions.md` で配る。Issue・PR の作成・コメント・更新・クローズと、Issue に紐づくブランチの作成は Claude に任せる前提で塞いでいない。塞ぎたい場合は deny に足す。スキルごとの影響は [permissions.md](../../../../docs/policies/skill-permission-map.md) の対応表を見る
- ファイル・ブランチ・タグ・stash の削除（`rm`・`git branch -d`・PowerShell の `Remove-Item` など）も deny で塞いでいる。作業用の一時ファイルは `tmp/<ブランチ名>/work/<目的>/` に置き、消さずに済むようにする。消すときは人が行う
- `settings.json` の `env` に `PYTHONDONTWRITEBYTECODE=1` を入れ、Python のキャッシュ（`__pycache__`）を作らない。理由は [P4](../../../../docs/policies/p04-tmp-output.md)、Python 専用の設定を配る理由は [P6](../../../../docs/policies/p06-common-template.md) を見る。既存の `settings.json` は上書きしない。衝突したときに「手でマージ」を選ぶと、Skill が `env` も足す。それ以外は `env` に手で足す。足さなくても、`tmp-output.md` が `python -B` での実行を Claude に伝える
- 既存の `README.md` に本文がある場合、Skill は本文を `docs/` 配下へ移して README を案内板に作り替えることを提案する。移動先は承認を得てから決め、本文は要約・削除しない
- `.gitignore`・`.vscode/`・`cspell.json`・`.claude/settings.json`・`lefthook.yml` が既にある場合は上書きせず、足りない行・キーだけを追記する方針で手でマージする
- スペルチェックの除外語は `cspell.json` に置く。`.vscode/settings.json` の `cSpell.words` は VS Code の拡張機能しか読まず、CI の cspell には効かない
- `pr-checks.yml` のスペルチェックは、`npx` で版を固定した cspell を取得して動かす。版は `files/.github/workflows/pr-checks.yml` と、Skill の候補の洗い出しのコマンド（[tooling.md](tooling.md) の「スペルチェックの除外語」）の 2 か所に書いてある。版を上げるときは両方をそろえる
- `pr-checks.yml` のワークフローの検査は、`pipx` で版を固定した zizmor を取得して動かす。版は `files/.github/workflows/pr-checks.yml` に書いてあり、Dependabot は上げない。zizmor は、リポジトリ直下の `.github/dependabot.yml` も検査する。`check-workflows.sh` は、ランナーに入っている `yq` と `jq` を使う
- `label-pr-by-title.yml` は `pull_request` で動く。fork の PR はトークンが読み取り専用のため飛ばし、コンフリクトのある PR では GitHub がワークフローを動かさない。`pull_request_target` は使わない。公開リポジトリでは GitHub が既定で止め、利用先ごとに設定の変更が要るため
- 振り返りの Issue フォーム（`aidd_retro.yml`）の点検には、`aidd` と `claude-security` のプラグインが要る。`init-repo` はどちらも入れないため、使う人が入れる
- `commitlint.config.mjs` は設定だけ。ESM の形式（`.mjs`）のため、`package.json` の `type` に関係なく読み込める。実行には `@commitlint/cli` と `@commitlint/config-conventional` の導入と、`lefthook install` による Git のフックの配線（`lefthook.yml` の `commit-msg` が呼ぶ）が要る。Node のプロジェクトが前提だが、コミット規約の検証は土台の考え方のため配る（[P6](../../../../docs/policies/p06-common-template.md) の例外）

## 除外したもの

導入先で使い回せない、またはプロジェクト固有の前提が強いものは収録していない。

| 除外したもの | 理由 |
| --- | --- |
| Copilot 向けの指示ファイル（`.github/copilot-instructions.md`・`.github/instructions/`） | 本テンプレートは Claude Code のハーネスを対象にする |
| ビルド・テストの CI ワークフロー | 言語・フレームワーク依存。中身はプロジェクトごとに作る |
| デプロイ系ワークフロー | 配信構成（ホスティング・CDN・静的化）専用 |
| アプリ固有のログ監視フック | 対象プロダクト専用 |
| Skill・エージェント・Workflow | プラグイン本体として配布済み。リポジトリへコピーしない |
| 言語別の実装ルール（HTML / JavaScript / Terraform / テスト等） | 採用技術に依存する。技術スタック別の Skill（`/project:gas`・`/project:terraform` 等）が配るか、必要なリポジトリで `.claude/rules/` に追加する |
| Terraform の秘匿ファイル（`*.tfvars`・`*.tfstate` 等）の deny と、破壊的なコマンドの検出 | Terraform を使うリポジトリにだけ要る。`/project:terraform` が `settings.json` に deny を足し、`guard-terraform.sh` で止める |
| clasp の認証情報（`.clasprc.json`）の deny と、`clasp push`・`login` などの検出 | GAS を使うリポジトリにだけ要る。`/project:gas` が `settings.json` に deny を足し、`guard-clasp.sh` で止める |
| AWS CLI の削除・ログインの deny と、削除のコマンドの検出 | AWS CLI を使うリポジトリにだけ要る。`/project:aws` が `settings.json` に deny を足し、`guard-destructive.sh` に検出を足す |
| 言語別の Lint・整形のツールの設定（ESLint・stylelint など） | 使うツールはプロジェクトで決める。Skill が既存の設定を探して `lefthook.yml` に足すか、技術スタック別の Skill が足す |
| 整形のツールの拡張子の改行の指定（`.gitattributes` の `*.js text eol=lf` など） | 拡張子は技術に依る。整形のツールが LF を求めるとき、Skill が `claude-edit` の整形の `glob` と同じ拡張子の行を提案する |
| PowerShell 版のフック（`.claude/hooks/*.ps1`） | 同じ守りを 2 つの版で保守すると、片方だけが直されて守りがずれる。フックは bash の形だけを配り、Windows では Git for Windows（Git Bash）を入れる。Skill が導入時に使う環境を聞き、要る道具を示す（[setup-questions.md](setup-questions.md) の「想定する環境」。#273） |
| `docker compose down -v` の検出 | Docker のローカル環境を配るのは `/project:wordpress` だけ。そのスキルが `guard-destructive.sh` に足す |

## なぜ Skill として配るのか

Claude Code のプラグインは Skill・エージェント・フック・MCP サーバーを**セッションへ読み込ませる**仕組みで、導入先リポジトリへファイルを書き出す機能は持たない。プラグインの実体は `~/.claude/plugins/cache` に置かれ、ワークツリーとは別物として扱われる。

特に `.claude/rules/`（対象ファイルを開いた時に自動適用される規約）はプラグインからは配布できない。そのため「規約ファイルをリポジトリへ置く」こと自体を Skill の仕事にしている。`references/` との使い分けは [プラグインの README](../../README.md) を参照。
