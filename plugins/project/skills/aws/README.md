# aws

AWS CLI を使うリポジトリに、Claude が実データを消す・ログインするのを止める設定を足す Skill。

## 使い方

導入先のリポジトリのルートで Claude Code を開き、次を実行する。`.claude/settings.json`（土台）が無ければ、先に `/project:init-repo` を実行するかを Skill が聞く。引数は無い。

```text
/project:aws
```

現状の確認 → 変える内容の差分の提示 → 承認 → 反映、の順に進む。もう一度実行すると、足りないものだけを足す。手順の詳細は [SKILL.md](SKILL.md) を参照。

## 足すもの

足す行の一覧は [settings-additions.md](settings-additions.md) にある。

| 足す先 | 当たる操作 | 結果 |
| --- | --- | --- |
| `.claude/settings.json` の deny | `aws s3 rm`・`rb`・`mv`、`aws s3api delete-*`、`aws configure`、`aws login`・`aws sso login`、`~/.aws/` の認証情報の読み取り | 拒否する |
| `.claude/hooks/guard-destructive.sh` の `patterns` | オプションを挟んだ上の形、`--delete` 付きの `aws s3 sync`、各サービスの `delete-*`・`terminate-*` | 実行前に確認する |
| `.claude/settings.json` の `hooks.PreToolUse` | `guard-destructive.sh` の登録が無いか、`matcher` が古い形のとき | 登録を足すか、`matcher` を直す |

## 前提と制約

- 土台（`/project:init-repo`）の `settings.json` と `guard-destructive.sh` に足す。無いファイルは作らない。`settings.json` が無いと、拒否も実行前の確認も効かない
- 行末の `\`（PowerShell はバッククォート）で複数行に分けたコマンドは、確認が出ないことがある。フックが 1 行ずつ照合するため
- フックは `bash` を使う。Git Bash の無い Windows では、確認が出ない
- deny は、ルールの形に当たるコマンドしか拒否しない。`bash -c` を経由した実行は拒否されない
- `aws configure*` の deny は、読み取りの `aws configure list` も拒否する
- 確認の対象は、コマンドの名前で判定する。SDK やスクリプトからの削除は検出しない
- `aws` のコマンドは、Skill は実行しない

## 除外したもの

| 除外したもの | 理由 |
| --- | --- |
| S3 以外の削除の deny | タグの削除のような軽い操作まで人が実行することになるため、確認にとどめる |
| `delete-`・`terminate-` で始まらない削除（`aws sqs purge-queue` など） | 名前がサービスごとに違い、一覧を保ち続けられないため。使うものは `patterns` に足す |
| AWS の実装規約（`.claude/rules/`） | 使うサービスと構成の管理方法が、プロジェクトごとに違う |
