---
name: setup-desktop
description: Claude がデスクトップのアプリを操作できるように agent-desktop を入れ（MCP への登録は任意）、アプリを閉じる操作を止めるガードと、リポジトリに専用の操作の手段があればそちらを優先する決まりを、ユーザー全体の設定に足す。--uninstall でガードと決まりを取り外せる。Claude にアプリを操作させる準備をしたい時に使用する
disable-model-invocation: true
allowed-tools: Read, Bash(node --version:*), Bash(command -v agent-desktop), Bash(agent-desktop status), Bash(claude mcp get agent-desktop), Bash(uname -r), Bash(diff:*)
argument-hint: "[--uninstall（任意。省略時は導入・更新する。付けるとガードと決まりを取り外す）]"
---

# デスクトップ操作のセットアップ（setup-desktop）

Claude が [agent-desktop](https://github.com/vercel-labs/agent-desktop) でアプリを操作するための準備をする。デスクトップの操作はどのリポジトリでも同じアプリに届くため、ユーザー全体の設定にする。

| 項目 | すること |
| --- | --- |
| ガード | アプリを閉じる操作を実行前の確認にし、座標のマウス操作を拒否する。閉じると Claude Code のセッションごと止まるため |
| 本体 | agent-desktop が無ければ入れる |
| 操作の決まり | アプリの操作を頼まれたら、リポジトリの専用の手段（MCP・`CLAUDE.md` の決まりなど）を優先し、無いときに agent-desktop を使う |
| MCP の登録（任意） | agent-desktop を MCP サーバーとして登録する |

- 外へ書き込むもの：`~/.claude/desktop-guard/guard-desktop.js`（置き換え前の版は `.bak`）、`~/.claude/settings.json` の `permissions.ask`・`permissions.deny`・`hooks.PreToolUse`、`~/.claude/CLAUDE.md` の印で囲んだ節。承認を得れば、agent-desktop のインストールと、ユーザースコープへの MCP の登録
- 人がすること：変更計画の承認、OS の権限の許可（macOS のアクセシビリティなど）。取り外すときの削除

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-desktop/install.md` | 手順 2 で判定するとき、手順 4 でガードと決まりを設定するとき、手順 5 で確かめて止まる範囲を伝えるとき。別の名前の MCP 登録が見つかったとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-desktop/agent-desktop.md` | 手順 1 で OS の権限が足りないとき、手順 4 で本体を入れるとき・MCP を登録するとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-desktop/scripts/guard-desktop.js` | ガードのフックの本体。手順 1 で差分を取るとき、手順 4 でコピーするとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-desktop/app-rule.md` | 操作の決まりの文面。手順 2 で比べるとき、手順 4 で足すとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-desktop/uninstall.md` | 引数に `--uninstall` があるとき |

## 想定している引数

| 引数 | 動き |
| --- | --- |
| 省略 | 導入・更新する（下の「手順」） |
| `--uninstall` | ガードと決まりを取り外す（`uninstall.md`） |

表に無い指定は、使える指定を示して聞く。

## 手順

### 1. 現状を確認する

1. `node --version` を実行し、Node.js 18 以上が使えることを確かめる。使えなければ何も変えず、Node.js のインストールを案内する。フックが動かないと、終了のキー（Alt+F4 など）が確認なしで通るため
1. `command -v agent-desktop`（PowerShell では `Get-Command agent-desktop`）で、本体があるかを調べる。あれば `agent-desktop status` で、動くかと OS の権限を確かめる。権限が足りなければ、`agent-desktop.md` の「OS の権限が足りない場合」に従って案内する
1. `claude mcp get agent-desktop` で、MCP の登録があるかを調べる。別の名前の登録は、次のコマンドで探す。一覧の全体は出さない。ほかのサーバーの行に、トークン入りの URL があることがあるため

    ```bash
    claude mcp list | grep -i agent-desktop
    ```

    PowerShell では `claude mcp list | Select-String agent-desktop`。

1. `~/.claude/settings.json` と `~/.claude/CLAUDE.md` を Read する。無ければ新規作成になる
1. `~/.claude/desktop-guard/guard-desktop.js` が既にあれば、同梱版との差分を取る

    ```bash
    diff -u ~/.claude/desktop-guard/guard-desktop.js "${CLAUDE_PLUGIN_ROOT}/skills/setup-desktop/scripts/guard-desktop.js"
    ```

### 2. 状態を判定する

`install.md` の「判定」で、ガードと決まりを「同一・未設定・異なる」に分ける。すべて「同一」で、本体があり、MCP が（別の名前を含めて）登録済みなら、そう伝えて**終了する**。

### 3. 変更計画を示して承認を得る（必須）

足りない項目と「異なる」項目を表で示し、どれを設定するかを聞く。MCP の登録は任意だと添える。

「異なる」項目は、今の内容と置き換え後の内容の違いを示し（スクリプトは手順 1 の差分）、置き換えるか据え置くかを項目ごとに選んでもらう。手で直した内容を、知らないうちに消さないため。

あわせて、当てはまるものを伝える。

- 本体を入れる場合：実行するコマンド
- 別の名前の MCP 登録がある場合：その名前の操作にもガードを足すこと。`agent-desktop` の名前では重ねて登録しないこと
- 座標のマウス操作は拒否になり、座標でしか押せない画面は操作できなくなること
- `settings.json` に `disableAllHooks: true` がある場合：フックは動かず、終了のキー（Alt+F4 など）が確認なしで通ること

### 4. 設定する

承認を得た項目だけを、次の順に設定する。ガードを先にするのは、操作できるのに止まらない時間を作らないため。ガードの設定に失敗したら、本体と MCP には進まない。

1. ガード：`install.md` の「スクリプトを配置する」「設定を足す」
1. 本体：`agent-desktop.md` の「本体を入れる」「動くかを確かめる」
1. 操作の決まり：`install.md` の「操作の決まりを足す」
1. MCP の登録：`agent-desktop.md` の「MCP サーバーとして登録する」

### 5. 確かめて報告する

`install.md` の「動作を確かめる」を実行し、次を報告する。

- 項目ごとの結果（設定した / 置き換えた / 据え置いた / 変更なし / 失敗した理由）
- `install.md` の「止まるもの・止まらないもの」。止まると思い込んだまま任せないようにするため
- 効くのは新しいセッションから
- OS の権限が足りないままなら、許可の方法
- 取り外しは `/config:setup-desktop --uninstall`
- プラグインの更新後は、再実行すると差分を確認して更新できる

## 禁止事項

- 承認なしに、設定・`CLAUDE.md`・スクリプトを書き換えたり、インストールや MCP の登録をしたりしない
- このスキルが足すもの以外のルール・フック・キーと、`CLAUDE.md` の印の外を、変更・整形しない
- 動作の確認のために、アプリを操作するコマンドや MCP のツールを実行しない。アプリが閉じるおそれがあるため（`agent-desktop status` は読むだけのため実行する）
- ファイルやフォルダを削除しない
- プロジェクトの `.claude/` には書き込まない（このスキルはユーザースコープ専用）

$ARGUMENTS
