# ステータスラインの判定・配置と書き方（setup-global）

手順 2・3 で `statusLine` を判定するとき、手順 4 で `statusLine` を設定・置き換え・更新するときと、`~/.claude/settings.json` を新規作成するときに読む。プラグインは `statusLine` を設定できず、ユーザーの `settings.json` では場所を表す変数が展開されないため、同梱版を `~/.claude/` にコピーして使う。

## `statusLine` の判定

手順 2 で、`statusLine` のキーがあるときに、次で「同一」か「異なる」かを決める。

| 状態 | 条件 |
| --- | --- |
| 同一 | `type` が `command` で、`command` が `~/.claude/statusline/statusline.js` を `node` で実行し、`refreshInterval` が 1〜179（秒）。`~` を展開した絶対パスやクォートの有無は同一とみなす。`padding` 等の他のキーは問わない |
| 異なる（`refreshInterval` だけ） | `command` までは同一で、`refreshInterval` が無いか 180 以上 |
| 異なる | 上記以外（自作スクリプト・別のコマンド） |

`refreshInterval` は、推奨の 60 を足す（180 以上なら 60 に直す）案を示す。メイン会話が待っている間（Workflow が裏で動いている間など）も、`statusline.js` が `rate-limits.json` を書き直し、`aidd` の監査の監視が新しい使用率を読めるようにするため。監視は 3 分以上更新されていない値を古いとみなすため、3 分未満にする。据え置くと、監査の監視が値なしで動かないことがあると伝える。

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
    "command": "node ~/.claude/statusline/statusline.js",
    "refreshInterval": 60
  },
  "language": "japanese"
}
```

## `command` のパス

スラッシュ区切りで書く。Windows では Claude Code がステータスラインを Git Bash 経由で実行するため、バックスラッシュは区切りとして解釈されない。`~` は Windows でもホームディレクトリに展開される。
