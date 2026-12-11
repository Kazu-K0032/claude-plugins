# ガードと操作の決まりを取り外す（setup-desktop）

引数に `--uninstall` があるときに読む。このスキルが足した設定と決まりを外し、削除は利用者に頼む。

## 手順

1. `~/.claude/settings.json` を Read し、`install.md` の「設定を足す」「別の名前の MCP 登録がある場合」にある ask・deny の行と、`command` か `args` に `desktop-guard/guard-desktop.js` を含むフックを探す。別の名前は、そのフックの `matcher` にある `mcp__<名前>__` で分かる。Windows のバックスラッシュ区切りも同じとみなす
1. `~/.claude/CLAUDE.md` を Read し、`<!-- setup-desktop:app-operation:start -->` から終了の印までの節を探す
1. 外す行・フック・節を示し、承認を得る。どれも無ければ、入っていないと伝えて手順 5 へ進む
1. Edit で、その行・フック・節だけを外す。ほかのルール・フック・キーと、印の外は変えない
    - 外した結果、空になる配列とキー（`ask`・`deny`・`PreToolUse`・`hooks`・`permissions`）は消す
    - 書き換えた後に Read し、JSON として壊れていないことを確かめる
1. `~/.claude/desktop-guard/` が残っていれば、削除のコマンドを示す。Claude は実行しない

    ```text
    ! rm -rf ~/.claude/desktop-guard
    ```

    PowerShell では `! Remove-Item -Recurse -Force "$HOME/.claude/desktop-guard"`。

1. 結果を報告する。新しいセッションから、確認も拒否も出なくなる。agent-desktop 本体と MCP の登録は残るため、**ガードなしで操作できる状態になる**ことを伝え、要らなければ下の「本体と MCP の登録も消す場合」のコマンドを示す。Claude は実行しない

## 本体と MCP の登録も消す場合

登録の名前を調べ、見つかった名前ごとに削除のコマンドを示す。別の名前で登録されていることがあるため。

```bash
claude mcp list | grep -i agent-desktop
```

PowerShell では `claude mcp list | Select-String agent-desktop`。

```text
! claude mcp remove <登録の名前>
```

本体は、入れ方に合うコマンドを示す。Homebrew で入れたかは、`brew list agent-desktop` が成功するかで分かる。

| 入れ方 | コマンド |
| --- | --- |
| npm | `! npm uninstall -g agent-desktop` |
| Homebrew | `! brew uninstall agent-desktop` |
