# ステータスラインの配置と書き方（setup-global）

手順 4 で、`statusLine` を設定・置き換え・更新するときと、`~/.claude/settings.json` を新規作成するときに読む。プラグインは `statusLine` を設定できず、ユーザーの `settings.json` では場所を表す変数が展開されないため、同梱版を `~/.claude/` にコピーして使う。

## スクリプトを配置する

既存の `statusline.js` を置き換える場合は、先に日時付きの `.bak` として残す。再実行で前回のバックアップを上書きしないため。`<同梱の statusline.js のパス>` は、`SKILL.md` の「参照ファイル」の表にあるパスにする。場所を表す変数は `SKILL.md` の中でしか置き換わらないため、この文書では使わない。

```bash
mkdir -p ~/.claude/statusline
[ -f ~/.claude/statusline/statusline.js ] && cp ~/.claude/statusline/statusline.js ~/.claude/statusline/statusline.js.$(date +%Y%m%d%H%M%S).bak
cp "<同梱の statusline.js のパス>" ~/.claude/statusline/statusline.js
```

## `settings.json` を新規作成する

`~/.claude/settings.json` が無いときは、次の内容で作成する。設定しない項目のキーは除く。

```json
{
  "statusLine": {
    "type": "command",
    "command": "node ~/.claude/statusline/statusline.js"
  },
  "language": "japanese"
}
```

## `command` のパス

スラッシュ区切りで書く。Windows では Claude Code がステータスラインを Git Bash 経由で実行するため、バックスラッシュは区切りとして解釈されない。`~` は Windows でもホームディレクトリに展開される。
