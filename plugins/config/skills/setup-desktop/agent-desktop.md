# agent-desktop 本体の導入と MCP の登録（setup-desktop）

手順 1 で OS の権限が足りないときと、手順 4 で agent-desktop 本体を入れる・MCP サーバーとして登録するときに読む。コマンドは [公式の README](https://github.com/vercel-labs/agent-desktop#install) に合わせている。

## 本体を入れる

```bash
npm install -g agent-desktop
```

- 対応する OS は、macOS 13 以降、Windows 10 1809 以降、Ubuntu 24.04 以降。当てはまらなければ入れずに伝える
- macOS と Linux で利用者が Homebrew を望む場合は、`brew install agent-desktop` にする
- WSL（`uname -r` に `microsoft` を含む）では、入れる前に、操作したいのがどちらのアプリかを聞く。WSL に入れたものは、Windows のアプリを操作できないため

  | 操作したいアプリ | 対応 |
  | --- | --- |
  | WSL の中の Linux のアプリ | 上のコマンドで入れる |
  | Windows のアプリ | WSL には入れない。Windows 側に入れて WSL から呼べるようにする必要があることを伝える。呼び方は環境ごとに違うため、このスキルは設定しない |

- 権限のエラーで失敗したら、`sudo` を付けて実行し直さず、出力を利用者に伝える。管理者の権限を使うかは人が決めるため

## 動くかを確かめる

```bash
agent-desktop status
```

## OS の権限が足りない場合

`agent-desktop status` の `data.permissions` に、`state` が `granted` でも `not_required` でもない項目があれば、利用者に許可してもらう。権限の変更は人が行うため。本体を今入れた場合も、前から入っていた場合も同じ。

- macOS：次のコマンドを示す。設定画面と案内が開く

    ```text
    ! agent-desktop permissions --guide
    ```

- Windows・Linux：足りない項目を伝え、`agent-desktop skills get platform` で読める OS ごとの説明に沿って案内する

## MCP サーバーとして登録する

登録は任意。登録しなくても、Claude は CLI で操作できる。利用者が選んだときだけ、次を実行する。

```bash
claude mcp add --scope user agent-desktop -- agent-desktop mcp
```

- 新しく登録するときの名前は `agent-desktop` にする。ガードのルールとフックは、この名前で MCP の操作に当てるため
- 別の名前の登録が見つかっていれば、登録しない。同じツールが二重になるため。ガードは `install.md` の「別の名前の MCP 登録がある場合」で足す
- 手順 1 の `claude mcp get agent-desktop` で登録が見つかっていれば、上書きしない
- ガードを入れていないときは登録しない。MCP のツールが、確認なしで使えるようになるため
- 登録は新しいセッションから効く
