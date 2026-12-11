# 配置とフックの追加（setup-notify）

手順 2 で状態を判定するとき、手順 4 で設定するとき、手順 5 で動作を確かめるときに読む。ユーザーの `settings.json` ではプラグインの場所を表す変数が展開されないため、同梱版を `~/.claude/notify/` にコピーして使う。

## 判定

| 項目 | 同一 | 未設定 | 異なる |
| --- | --- | --- | --- |
| `notify.js` | 同梱版と差分なし | ファイルが無い | 差分あり |
| 各イベントのフック | `command` が `node`、`args` が `notify.js` の絶対パスだけ、`timeout` が 15。`Notification` は `matcher` が `permission_prompt\|elicitation_dialog` | `args` か `command` に `notify/notify.js` を含む項目が無い | 含む項目はあるが、上と違う |

## スクリプトを配置する

既存の `notify.js` を置き換える場合は、先に日時付きの `.bak` として残す。`<同梱の notify.js のパス>` は、`SKILL.md` の「参照ファイル」の表にあるパスにする。

```bash
mkdir -p ~/.claude/notify
[ -f ~/.claude/notify/notify.js ] && cp ~/.claude/notify/notify.js ~/.claude/notify/notify.js.$(date +%Y%m%d%H%M%S).bak
cp "<同梱の notify.js のパス>" ~/.claude/notify/notify.js
```

## フックを足す

`args` はシェルを通らず、`~` が展開されない。そのため、次のコマンドで絶対パスを取り、`<notify.js の絶対パス>` に入れる。

```bash
node -p "require('path').join(require('os').homedir(), '.claude', 'notify', 'notify.js').split(require('path').sep).join('/')"
```

`~/.claude/settings.json` の `hooks` に、次の 3 つを足す。

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "node", "args": ["<notify.js の絶対パス>"], "timeout": 15 }
        ]
      }
    ],
    "StopFailure": [
      {
        "hooks": [
          { "type": "command", "command": "node", "args": ["<notify.js の絶対パス>"], "timeout": 15 }
        ]
      }
    ],
    "Notification": [
      {
        "matcher": "permission_prompt|elicitation_dialog",
        "hooks": [
          { "type": "command", "command": "node", "args": ["<notify.js の絶対パス>"], "timeout": 15 }
        ]
      }
    ]
  }
}
```

- 同じイベントにほかのフックがあれば、残したまま配列の末尾に足す
- 「異なる」項目は、`notify/notify.js` を含む項目だけを置き換える
- `settings.json` が無ければ、上の内容で作る
- 書き込んだ後に Read し、JSON として壊れていないことを確かめる

## 動作を確かめる

次を実行する。通知が 1 件出る（送り先を設定済みなら、スマホにも届く）。何も出力せず、終了コードが 0 なら成功。

```bash
echo '{"hook_event_name":"Stop","background_tasks":[]}' | node ~/.claude/notify/notify.js; echo "終了コード: $?"
```

PowerShell では次の形にする。

```powershell
'{"hook_event_name":"Stop","background_tasks":[]}' | node "$HOME/.claude/notify/notify.js"; "終了コード: $LASTEXITCODE"
```

- 終了コードが 1 なら、出力された理由を利用者に伝える。`notify-send: コマンドがありません` なら、`libnotify` の導入を案内する
- 一時停止中（`config.json` か環境変数 `CLAUDE_NOTIFY_OFF`）は、何も出さずに終了コード 0 になる
- 終了コードが 0 でも通知が見えなければ、OS の通知の設定（集中モードなど）を確かめてもらう
