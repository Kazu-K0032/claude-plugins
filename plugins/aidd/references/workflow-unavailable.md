# Workflow が使えないとき

同梱の Workflow を入口のスキルから呼ぶ前に、`Workflow` ツールが使えないと分かったとき（`harness-audit`・`code-audit` の手順 1）と、名前でも `scriptPath` でも呼べなかったときに読む。

## 伝えること

指摘が 0 件だったとは伝えず、監査の前に止まったことと次の手だけを伝えて終わる。Workflow（動的ワークフロー）が切れている。

1. `/config` を開き、「Dynamic workflows」の行をオンにして、呼び直す。Pro では初期設定でオフのため、ここでオンにする
1. `/config` に行が無い、またはオンでも使えないときは、ほかの設定で切られている。次を確かめる
   - 設定ファイルの `disableWorkflows: true`
   - 環境変数 `CLAUDE_CODE_DISABLE_WORKFLOWS`。`enableWorkflows` を `true` にしても戻せない
   - 組織の管理設定。管理者に頼む
1. `/config` は端末の画面でしか開けない。VS Code の拡張とデスクトップアプリでは、`~/.claude/settings.json` に `"enableWorkflows": true` を書く

出典：[Orchestrate subagents at scale with dynamic workflows](https://code.claude.com/docs/en/workflows)（「Turn workflows off」）、[All settings](https://code.claude.com/docs/en/settings-reference)（`enableWorkflows`・`disableWorkflows`）、[Settings files and precedence](https://code.claude.com/docs/en/settings)（`/config` は端末の画面）
