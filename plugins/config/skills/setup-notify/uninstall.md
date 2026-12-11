# 通知フックを取り外す（setup-notify）

引数に `--uninstall` があるときに読む。`settings.json` から通知のフックを外し、フォルダの削除は利用者に頼む。

## 手順

1. `~/.claude/settings.json` を Read し、`hooks` の中で `command` か `args` に `notify/notify.js` を含む項目を探す。Windows のバックスラッシュ区切りも同じとみなす
1. 外す項目があれば、どのイベントから何を外すかを示し、承認を得る。無ければ、フックは入っていないと伝えて手順 4 へ進む
1. Edit で、その項目だけを外す。ほかのフックとキーは変えない
    - 外した結果、`hooks` の配列が空になる `matcher` のまとまりは、まとまりごと消す
    - イベントの配列が空になれば、イベントのキーも消す。`hooks` が空になれば、`hooks` も消す
    - 書き換えた後に Read し、JSON として壊れていないことを確かめる
1. `~/.claude/notify/` が残っていれば、削除のコマンドを示す。Claude は実行しない。スマホの送り先（`ntfy-url`）も一緒に消えることを添える

    ```text
    ! rm -rf ~/.claude/notify
    ```

    PowerShell では `! Remove-Item -Recurse -Force "$HOME/.claude/notify"`。

1. 結果を報告する。フックを外した時点で通知は出なくなる。環境変数 `CLAUDE_NOTIFY_OFF`・`NTFY_TOPIC_URL` を自分で設定していれば、不要になったことも伝える
