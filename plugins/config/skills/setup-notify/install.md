# 配置とフックの追加（setup-notify）

手順 1 でリポジトリ側の通知のフックを調べるとき、手順 2 で状態を判定するとき、手順 4 で設定するとき、手順 5 で動作を確かめるときに読む。ユーザーの `settings.json` ではプラグインの場所を表す変数が展開されないため、同梱版を `~/.claude/notify/` にコピーして使う。

## 目次

- リポジトリ側の通知のフックを調べる（手順 1〜3）
- 判定（手順 2）
- スクリプトを配置する（手順 4）
- フックを足す（手順 4）
- 動作を確かめる（手順 5）

## リポジトリ側の通知のフックを調べる

利用先のリポジトリの設定に同じ通知のフックがあると、ユーザー側に入れたときに同じ通知が 2 回出る。そのため、手順 1 で読んで調べ、手順 2・3 で知らせる。リポジトリ側には書き込まず、フックを外すかは利用者が決める。チームで共有している場合があるため。

### 読む場所

作業ディレクトリの次の 2 つを Read する。

- `.claude/settings.json`
- `.claude/settings.local.json`

作業ディレクトリがホーム（`~`）のときは、`.claude/settings.json` が `~/.claude/settings.json`（ユーザー側の設定）と同じファイルになる。ユーザー側に入れた通知を、リポジトリ側の二重と取り違えるため、このファイルは読まない。

無いファイルは、無いものとして進む。JSON として読めないファイルも無いものとして進むが、その中にフックがあっても分からないため、次の 1 行で知らせる（`<ファイル>` は読めなかったファイル名）。

```text
<ファイル> は JSON として読めなかったため、リポジトリ側の通知のフックを調べられていません。
```

知らせる場面は、手順 2 で「同一」のまま終了するときと、手順 3 で変更計画を示すときの 2 つ。どちらも、リポジトリ側の通知のフック（あれば）を知らせた後に続け、手順 3 では変更計画の表の前に置く。承認も書き込みも求めないことと、導入を止めないことは変わらない。

### 見る場所と見分け方

- 見る場所：`hooks` の `Stop`・`StopFailure`・`Notification`
- 見分け方：各項目の `hooks` の中で、`command` か `args` に `notify` を含むものを、通知のフックとする

この見分け方は、下の「判定」（`notify/notify.js` を含むか）とは別のもので、ユーザー側の判定には使わない。リポジトリ側では、スクリプトの置き場所が決まっていないため。

### 知らせる形

手順 3 では、変更計画の表の前に次の表を示す。1 つのフックを 1 行にする。

| ファイル | イベント | `command` | `args` |
| --- | --- | --- | --- |
| `.claude/settings.json` | `Stop` | `node` | `["scripts/notify.js"]` |

続けて、次の 3 つを伝える。導入は止めず、承認は今までどおり取る。

- ユーザー側にも入れると、同じ通知が 2 回出る
- リポジトリ側のフックを外すかは、利用者が決める
- このスキルは、リポジトリ側の設定に書き込まない

手順 2 で、すべて「同一」で終了するときは、ファイルとイベントを 1 行で知らせる。承認も書き込みも求めない。

```text
リポジトリ側にも通知のフックがあり、同じ通知が 2 回出ています（.claude/settings.json の Stop・Notification）。外すかはお任せします。
```

### 見つけられないもの

- 名前に `notify` を含まないスクリプトの通知
- 作業ディレクトリより上の階層にある設定（サブディレクトリで動かしたとき）
- プラグインが持つフック
- 管理者の設定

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
