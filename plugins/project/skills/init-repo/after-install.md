# 導入後にやること

`init-repo` の手順 6 で、コピーが終わった後に、残作業として利用者に示す。

## 残作業

1. `CLAUDE.md` / `README.md` / `.claude/rules/env.md` / `docs/strategies/` の `TODO:` 行を、このリポジトリの実態に書き換える（埋めたら行ごと削除する）
1. `docs/specs/`・`docs/architecture/` の雛形（`*.template.*`）から実物を作る。作り方は `docs/README.md` の「雛形から実物を作るとき」。構成図は、`architecture.template.drawio` を draw.io で開いて実際の構成に描き直し、PNG に書き出す。実物を作ったら、雛形の削除を提案する
1. `.claude/settings.json` の `permissions.deny` を、このリポジトリの秘匿ファイル配置に合わせる
1. 手順 2 で、想定する環境に要る道具（Windows では Git for Windows の Git Bash と jq）が無いと分かったときは、入れ方（`setup-questions.md` の「想定する環境」）を示す。無いと、フックが起動できず、ガードも編集後の Lint も動かない。チームのほかの人の環境にも要ることを伝える
1. 手順 2 で「自分で入れる」を選んだときと、Claude が入れられなかったときは、lefthook（最低の版は `README.md` の「前提と制約」）と、手順 5 で `lefthook.yml` に書いたツールを入れる。入れ方は `tooling.md` の「入れ方を決める」で決めたもの（手順 2 で判定したか聞いて決めたパッケージマネージャー）を示す（[導入の方法](https://lefthook.dev/install/)）。Node のパッケージで入れると、Git のフックも入る。winget で入れたときは、Claude Code を再起動してから、編集後の Lint が動くかを確かめる。検査の対象を絞るときは、`.claude/hooks/post-edit-lint.sh` 冒頭の `TARGET_PREFIX` を直す
1. `.claude/hooks/guard-destructive.sh` の `patterns` に、このプロジェクト固有の破壊的操作（クラウド CLI の削除系・本番ホストへの接続等）を追記する
1. `commitlint.config.mjs` を使うなら、`@commitlint/cli` と `@commitlint/config-conventional` を devDependencies に追加し、`lefthook install` で Git のフックを入れる。`lefthook.yml` の `commit-msg` が commitlint を呼ぶ（入っていなければ飛ばす）。`.git/` の下を書き換えるため、人が実行する
1. GitHub のリポジトリの Settings の Advanced Security で、シークレットスキャンの push protection を有効にする。秘密が入った push を、リポジトリに入る前に止めるため。リポジトリの設定の変更のため、人が行う。非公開のリポジトリは GitHub Secret Protection の契約が要る（[push protection の有効化](https://docs.github.com/ja/code-security/secret-scanning/enabling-secret-scanning-features/enabling-push-protection-for-your-repository)）
1. `.github/workflows/` には「シークレットスキャン」「スペルチェック」「ワークフローの検査」「ラベル同期」「PR のラベルの付け直し」しか入っていない。ビルド・テストの CI はプロジェクト側で作る
1. 既存のワークフローがあれば、`pr-checks.yml` の「ワークフローの検査」に通るよう直す（SHA の固定・`permissions: {}`・`timeout-minutes` など。規約は `.claude/rules/github-actions.md`）。直さないと、導入の直後の PR で検査が落ちる。手元では `pipx run zizmor==<版> .` と `bash .github/scripts/check-workflows.sh` で同じ検査を流せる
1. `pr-checks.yml` の `pull_request` の `branches`（既定は `main`）を、保護ブランチに合わせる（例：`develop` に PR を溜めるなら `[main, develop]`）。合わせないと、そのブランチへの PR で検査が動かない
1. 導入時の問いで書き換えるのは、今回新しく入れた `pr-checks.yml` だけ。前からある `pr-checks.yml` で、ドラフトの間は検査を動かさないようにしたいときは、`setup-questions.md` の「ドラフトの PR での検査」の書き換えを手で当てる。動かさない形にすると、ドラフトを `GITHUB_TOKEN` で解除する自動化がある場合は、検査が動かないまま成功扱いでマージできるため、人が解除する
1. 手順 2 で動かさない側を選び、前からある `.claude/rules/github-actions.md` を書き換えなかったときは、「トリガーを決める場合」が `pr-checks.yml` と食い違うことと、差し替える行（`setup-questions.md` の「github-actions.md の書き換え」）を示す。規約に合わせて `ready_for_review` を外すと、解除しても検査が動かないため
1. `sync-labels.yml` は、`labels.yml` に無いラベルを消さない（`skip-delete: true`）。消して `labels.yml` にそろえたいときは、使っているラベルを `labels.yml` に足してから `false` にする。消したラベルは Issue・PR からも外れ、戻せない
1. `label-pr-by-title.yml` は、PR のタイトルが `【Bug】` などの分類（前の書式の `[Bug]` も）で始まるときだけ、分類のラベルを付け直す。手で付けた分類のラベルも、タイトルに合わなければ外れる。タイトルの決まりが違うリポジトリでは何もしない。fork からの PR では動かないため、ラベルは人が付ける
1. Issue テンプレートを入れたら、`.github/ISSUE_TEMPLATE/release.yml` の「事前確認」と「リリース手順」を、このリポジトリのデプロイの方式に合わせる。テンプレートは、検証環境があり、リリース用ブランチへのマージでデプロイワークフローが動く構成を前提にしている（例：`main` へのマージでホスティングが自動でデプロイするなら、リリース用ブランチとデプロイワークフローの行をその方式の手順に置き換える）
1. 既存の `.sh` と、手順 5 で `.gitattributes` に足した拡張子のファイルが CRLF でコミットされているときは、`.gitattributes` を入れた後に `git add --renormalize .` で LF にそろえる。LF にそろえる差分が出るため、内容を確かめてから人がコミットする。CRLF のままだと、Linux の bash でそのフックが動かず、整形のツールの検査も通らない
