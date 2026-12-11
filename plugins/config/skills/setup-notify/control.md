# 通知の一時停止と再開（setup-notify）

引数に `--off` か `--on` があるときに読む。フックは残したまま、`~/.claude/notify/config.json` の `off` で止める通知を指定する。スクリプトは通知のたびにこのファイルを読むため、次の通知から効き、再起動は要らない。引数で指示されているため、承認は聞かずに書き換え、結果を報告する。

## 種類

| 絞り込み | `off` に入れる値 | 通知 |
| --- | --- | --- |
| `--done-only` | `done` | 応答の完了 |
| `--error-only` | `error` | API エラーでの中断 |
| `--input-only` | `input` | 許可や回答の入力待ち |
| なし | 3 つすべて | すべて |

## 手順

1. `~/.claude/notify/notify.js` が無ければ、導入されていないと伝えて終わる
1. `~/.claude/notify/config.json` を Read する。無ければ `{"off": []}` として扱う。JSON として読めなければ、中身を示して作り直してよいかを聞く
1. `--off` なら対象の値を `off` に足し、`--on` なら対象の値を外す。ほかのキーは変えない。変化が無ければ書かない

    ```json
    { "off": ["done"] }
    ```

1. 今どの通知が出て、どれが止まっているかを表で報告する

## 環境変数で止まっている場合

環境変数 `CLAUDE_NOTIFY_OFF`（`all`、または `done,error,input` をカンマ区切り）でも通知は止まる。`--on` はこの変数を変えない。`~/.claude/settings.json` の `env` にあるか、カレントディレクトリの `.claude/settings.json`・`.claude/settings.local.json` の `env` にあれば、まだ止まる通知と、直すファイルを伝える。
