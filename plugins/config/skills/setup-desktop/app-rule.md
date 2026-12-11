<!-- setup-desktop:app-operation:start -->
## アプリの操作を頼まれたとき

- 先に、作業中のリポジトリに専用の操作の手段があるかを確かめ、あればそれを使う。そのアプリに合わせた手順と注意が入っているため
  - `CLAUDE.md`・`.claude/rules/` にある、アプリや画面の操作の決まり
  - リポジトリの MCP サーバー（`.mcp.json`）のツール
  - `.claude/skills/`・`.claude/commands/` にある操作のスキル・コマンド
  - README や `package.json` の `scripts` などにある起動・操作のコマンド
- 専用の手段が無いとき、または専用の手段ではできない操作だけ、agent-desktop を使う
- agent-desktop を初めて使う前に、`agent-desktop skills get desktop` と `agent-desktop skills get platform` を読み、それに従う。入れた版に合った使い方が書かれているため
<!-- setup-desktop:app-operation:end -->
