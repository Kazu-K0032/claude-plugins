# スマホでも通知を受け取る（setup-notify）

利用者にスマホでの受け取り方を案内するときと、通知が届かないと言われたときに読む。外部サービスの [ntfy](https://ntfy.sh/) を使う。送るのはイベントごとの決まった文だけで、会話の内容やフォルダ名は送らない。

手順は利用者が行う。トピック名（通知の宛先の名前）は、知る人なら誰でも読み書きできる。パスワードと同じように扱い、Claude との会話に貼らないよう伝える。

## 設定する

1. Claude Code の外のターミナルで、推測されにくいトピック名を作る

    ```bash
    node -e "console.log('claude-' + require('crypto').randomUUID().replaceAll('-', ''))"
    ```

1. スマホに ntfy のアプリを入れ、その名前を購読する（[公式の手順](https://docs.ntfy.sh/subscribe/phone/)）。「トピック名」には `https://` を付けずに名前だけを入れ、「他のサーバーを使用」はチェックしない
1. PC の `~/.claude/notify/ntfy-url` に、`https://ntfy.sh/` を付けた URL を 1 行で書く。エディタで書くか、Claude Code の外のターミナルで次を実行する

    ```bash
    echo 'https://ntfy.sh/<トピック名>' > ~/.claude/notify/ntfy-url
    ```

    PowerShell では次の形にする。

    ```powershell
    Set-Content -Encoding ascii "$HOME/.claude/notify/ntfy-url" "https://ntfy.sh/<トピック名>"
    ```

1. Claude Code に一言送り、返事の後にスマホへ「Claude Code: 完了」が届くことを確かめる。再起動は要らない

ファイルの代わりに、環境変数 `NTFY_TOPIC_URL` に URL を入れてもよい。両方あれば環境変数を使う。やめるときは、ファイルか環境変数を消す。

## 届かないとき

先に、直接送って、PC とスマホのどちらの問題かを切り分ける。Claude Code の外のターミナルで実行する。

```bash
curl -d test https://ntfy.sh/<トピック名>
```

PowerShell では `Invoke-RestMethod -Method Post -Uri "https://ntfy.sh/<トピック名>" -Body "test"`。

| 症状 | 原因 | 直し方 |
| --- | --- | --- |
| `test` も届かない | アプリの購読か、通知の許可 | 購読の一覧と、スマホの通知の許可を確かめる |
| アプリに `WebSocket upgrade failed with HTTP 404: Not Found` が出る | サーバーの URL に、トピック名まで入れている | 購読を削除し、名前だけで購読し直す |
| `test` は届くが、通知は届かない | `ntfy-url` が無い・空・1 行目が URL でない | 1 行目に URL を書く |
| 同上 | 通知を一時停止している | `/config:setup-notify --on` |
| 同上 | 古い `NTFY_TOPIC_URL` が環境変数にある | 環境変数を消すか直す |

送信の失敗は、完了の通知（`Stop`）ではフックのエラーとして理由が返る。中断（`StopFailure`）と入力待ち（`Notification`）は、Claude Code がフックの終了コードを無視するため、失敗が画面に出ない。
