# ガードと操作の決まりの追加（setup-desktop）

手順 2 で状態を判定するとき、手順 4 でガードと決まりを設定するとき、手順 5 で確かめて止まる範囲を伝えるときに読む。ユーザーの `settings.json` ではプラグインの場所を表す変数が展開されないため、同梱版を `~/.claude/desktop-guard/` にコピーして使う。

## 目次

- 判定
- スクリプトを配置する
- 設定を足す
- 別の名前の MCP 登録がある場合
- 操作の決まりを足す
- 動作を確かめる
- 止まるもの・止まらないもの

## 判定

| 項目 | 同一 | 未設定 | 異なる |
| --- | --- | --- | --- |
| `guard-desktop.js` | 同梱版と差分なし | ファイルが無い | 差分あり |
| ask・deny | 下の行がすべてある | 下の行が 1 つも無い | 一部だけある（足りない行を足す） |
| フック | `matcher` に下の名前がすべてあり、`hooks` の中身が下と同じ（`matcher` に別の名前の MCP が多いだけなら同一） | `args` か `command` に `desktop-guard/guard-desktop.js` を含む項目が無い | 含む項目はあるが、下と違う |
| 操作の決まり（`~/.claude/CLAUDE.md`） | 印が 1 組あり、中身が `app-rule.md` と同じ | ファイルが無い、または印が無い | 印が 1 組あり、中身が違う |

別の名前の MCP 登録があるときは、「別の名前の MCP 登録がある場合」の行と `matcher` も含めて比べる。

操作の決まりの印は、開始が `<!-- setup-desktop:app-operation:start -->`、終了が `<!-- setup-desktop:app-operation:end -->`。片方しか無い・2 組以上ある・順番が逆のときは、書き込まずに、どこがおかしいかを伝える。位置を推測すると、手書きの指示を消すおそれがあるため。

## スクリプトを配置する

既存の `guard-desktop.js` を置き換える場合は、先に日時付きの `.bak` として残す。`<同梱の guard-desktop.js のパス>` は、`SKILL.md` の「参照ファイル」の表にあるパスにする。

```bash
mkdir -p ~/.claude/desktop-guard
[ -f ~/.claude/desktop-guard/guard-desktop.js ] && cp ~/.claude/desktop-guard/guard-desktop.js ~/.claude/desktop-guard/guard-desktop.js.$(date +%Y%m%d%H%M%S).bak
cp "<同梱の guard-desktop.js のパス>" ~/.claude/desktop-guard/guard-desktop.js
```

## 設定を足す

`args` はシェルを通らず、`~` が展開されない。そのため、次のコマンドで絶対パスを取り、`<guard-desktop.js の絶対パス>` に入れる。

```bash
node -p "require('path').join(require('os').homedir(), '.claude', 'desktop-guard', 'guard-desktop.js').split(require('path').sep).join('/')"
```

`~/.claude/settings.json` に、次のうち無いものを足す。`Bash(...)` の規則は PowerShell のツールにも MCP のツールにも効かないため、3 つの形を並べる。

```json
{
  "permissions": {
    "ask": [
      "Bash(agent-desktop close-app*)",
      "Bash(agent-desktop * close-app*)",
      "PowerShell(agent-desktop close-app*)",
      "PowerShell(agent-desktop * close-app*)",
      "mcp__agent-desktop__desktop_close_app"
    ],
    "deny": [
      "Bash(agent-desktop mouse-*)",
      "Bash(agent-desktop * mouse-*)",
      "PowerShell(agent-desktop mouse-*)",
      "PowerShell(agent-desktop * mouse-*)",
      "mcp__agent-desktop__desktop_mouse_*"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell|Monitor|mcp__agent-desktop__desktop_press|mcp__agent-desktop__desktop_batch",
        "hooks": [
          { "type": "command", "command": "node", "args": ["<guard-desktop.js の絶対パス>"], "timeout": 15 }
        ]
      }
    ]
  }
}
```

- 配列にほかの項目があれば、残したまま末尾に足す
- フックが「異なる」で、置き換えを選ばれたら、`desktop-guard/guard-desktop.js` を含む項目だけを置き換える
- 置き換えるときは、今の `matcher` にある別の名前の `mcp__<名前>__desktop_press`・`mcp__<名前>__desktop_batch` を残す。別のフォルダで足した名前は、今の `claude mcp list` に出ないことがあり、消すとその操作が確認なしで通るため
- `settings.json` が無ければ、上の内容で作る
- 書き込んだ後に Read し、JSON として壊れていないことを確かめる

## 別の名前の MCP 登録がある場合

手順 1 の `claude mcp list` で、`agent-desktop` 以外の名前（行の `:` より前）の登録が agent-desktop の `mcp` を起動していたら、その名前の操作にもガードを足す。権限ルールとフックは、サーバーの名前で当てるため。登録は消さず、名前も変えない。利用者がほかの設定でその名前を使っていることがあるため。

`<名前>` を見つけた名前に置き換えて、上の設定に次を足す。フックのスクリプトは、どの名前でもそのまま使える。

```text
permissions.ask   に足す行        mcp__<名前>__desktop_close_app
permissions.deny  に足す行        mcp__<名前>__desktop_mouse_*
フックの matcher の末尾に足す文字  |mcp__<名前>__desktop_press|mcp__<名前>__desktop_batch
```

## 操作の決まりを足す

`app-rule.md` の全文（印を含む）を、`~/.claude/CLAUDE.md` に入れる。印の外は利用者が書いた指示のため、触れない。

- ファイルが無い：`app-rule.md` の内容だけで作る
- 未設定：末尾に、空行を 1 つ挟んで足す
- 異なる：今の中身と `app-rule.md` を並べて示し、置き換えを選ばれたときだけ、印から印までを置き換える

## 動作を確かめる

フックに入力を渡すだけで、`agent-desktop` は実行しない。次の 1 行目は `"permissionDecision":"ask"` を含む出力になり、2 行目は何も出力しなければ成功。コマンドの文字列に Alt+F4 を含むため、読み込み済みのフックがこの確認の実行にも確認を出すことがある。

```bash
echo '{"tool_name":"mcp__agent-desktop__desktop_press","tool_input":{"combo":"alt+f4"}}' | node ~/.claude/desktop-guard/guard-desktop.js; echo
echo '{"tool_name":"mcp__agent-desktop__desktop_press","tool_input":{"combo":"enter"}}' | node ~/.claude/desktop-guard/guard-desktop.js
```

PowerShell では、`'<JSON>' | node "$HOME/.claude/desktop-guard/guard-desktop.js"` の形にする。

## 止まるもの・止まらないもの

| 操作 | 扱い |
| --- | --- |
| アプリの終了（`close-app`・`desktop_close_app`） | 実行前の確認 |
| 終了のキー（Alt+F4・Cmd+Q・Cmd+Option+Esc。Shift などを足した形も。`press`・`desktop_press`） | 実行前の確認 |
| 座標のマウス操作（`mouse-*`・`desktop_mouse_*`） | 拒否 |
| 一括実行（`batch`・`desktop_batch`）の中の上の操作 | 同じ扱い |
| `agent-desktop.exe`・`npx`・パス指定で呼んだ上の操作 | 同じ扱い |
| `bash -c "..."` などの文字列の中の上の操作 | 実行前の確認 |

次の操作は止まらない。

- `hover`・`drag` の座標指定
- 閉じるボタンの `click`、`ctrl+w`・`cmd+w` などほかのキー
- このスキルを実行した後に、別の名前で登録した MCP の操作。ルールとフックはサーバーの名前で当てるため。もう一度実行すると足せる
- ほかのリポジトリの `.mcp.json` だけにある、別の名前の登録の操作。そのリポジトリでこのスキルを実行しないと見つからないため
- スクリプトのファイルの中や、コマンド名を変数に入れた形からの実行
