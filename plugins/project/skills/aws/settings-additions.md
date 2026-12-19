# 足す deny と patterns

`aws` の手順 2・3 で使う。次のうち無いものを足す案を差分で示し、承認を得てから足す。ほかのキー・行と書式は変えない。

## deny

`.claude/settings.json` の `permissions.deny` に、次のうち無い行を足す。削除したデータは戻せず、ログインと認証情報の設定は人が行うため。`Bash(...)` の規則は PowerShell のツールに効かないため、組で置く。

```json
[
  "Bash(aws s3 rm *)",
  "Bash(aws s3 rb *)",
  "Bash(aws s3 mv *)",
  "Bash(aws s3api delete-*)",
  "Bash(aws configure*)",
  "Bash(aws sso login*)",
  "Bash(aws login*)",
  "PowerShell(aws s3 rm *)",
  "PowerShell(aws s3 rb *)",
  "PowerShell(aws s3 mv *)",
  "PowerShell(aws s3api delete-*)",
  "PowerShell(aws configure*)",
  "PowerShell(aws sso login*)",
  "PowerShell(aws login*)",
  "Read(~/.aws/credentials)",
  "Read(~/.aws/sso/**)",
  "Read(~/.aws/cli/cache/**)",
  "Read(~/.aws/login/cache/**)"
]
```

## patterns

`.claude/hooks/guard-destructive.sh` の `patterns=(` の配列の末尾（閉じる `)` の直前）に、次のうち無いパターンを、コメントごと足す。当たったコマンドは、実行前の確認になる。deny は `aws --profile prod s3 rm` のようにオプションを挟むと当たらないため、ここで拾う。

`rm|rb|mv` と `configure|login` の行は、末尾が `([[:space:]]|$)` の古い形があっても「無い」として、下の行を足す。古い行は消さずに残す。古い形は `aws configure;echo done` などを見逃すため。

パターンは、フックの変数（`pre`・`end`）を使わず、展開した形で書く。古い `init-repo` のフックには変数の定義が無く、変数を使うとフックが失敗するため。

```bash
# S3 の削除・移動。--profile などのオプションを、s3 の前後に挟んだ形も拾う。
# 語の終わりは ; & | ( ) < > でも区切り、手前はリダイレクト（2>&1・&>log）の & を越えて探す
'(^|[^[:alnum:]_-])aws[[:space:]]+(([^;&|]|>&|&>)*[[:space:]])?s3[[:space:]]+(([^;&|]|>&|&>)*[[:space:]])?(rm|rb|mv)([[:space:];&|()<>]|$)'
# --delete 付きの aws s3 sync。送り先にあって送り元に無いファイルが消える
'(^|[^[:alnum:]_-])aws[[:space:]]+([^;&|]*[[:space:]])?s3[[:space:]]+([^;&|]*[[:space:]])?sync[[:space:]][^;&|]*--delete'
# 各サービスの削除（delete-*・terminate-*）。消したリソースは戻せない。
# 操作名の前の語は文字を限らない。プロファイル名などに _ や . が入るため
'(^|[^[:alnum:]_-])aws[[:space:]]+[^;&|]*[[:space:]](delete|terminate)-'
# ログインと認証情報の設定。どのアカウントを操作するかは人が決める
'(^|[^[:alnum:]_-])aws[[:space:]]+(([^;&|]|>&|&>)*[[:space:]])?(configure|login|sso[[:space:]]+login)([[:space:];&|()<>]|$)'
```

## フックの配線を確かめる

`guard-destructive.sh` は、`.claude/settings.json` の `hooks.PreToolUse` に登録されていないと動かない。

- 登録の `matcher` が `"Bash"`・`"Bash|PowerShell"`（古い `init-repo` の形）なら、`"Bash|PowerShell|Monitor"` に直す案も差分に入れる。足りないと、PowerShell のツールや `Monitor` で打った `aws` を見逃すため
- 登録が無ければ、`"matcher": "Bash|PowerShell|Monitor"` で次を足す案を差分に入れる

```json
{
  "type": "command",
  "command": "bash .claude/hooks/guard-destructive.sh"
}
```

## ファイルが無い場合

どちらのファイルも作らない。あとで `/project:init-repo` を入れると衝突するため。

| 無いもの | 扱い |
| --- | --- |
| `.claude/settings.json` | deny とフックの登録を足さず、上の定義と `/project:init-repo` を伝える。`guard-destructive.sh` があっても登録が無いと動かないため、拒否も実行前の確認も効かないことを伝える |
| `.claude/hooks/guard-destructive.sh` | patterns とフックの登録を足さず、オプションを挟んだ形とほかのサービスの削除が止まらないことを伝える |
