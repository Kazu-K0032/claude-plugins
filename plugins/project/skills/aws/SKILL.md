---
name: aws
description: AWS CLI を使うリポジトリに、Claude による S3 の削除・ログイン・認証情報の読み取りを止める deny（.claude/settings.json）と、ほかのサービスの削除などを実行前の確認に回す検出（.claude/hooks/guard-destructive.sh）を足す。AWS CLI を使うリポジトリで、Claude に実データを消させないようにしたい時に使用する
disable-model-invocation: true
allowed-tools: Read, Glob, Grep
---

# AWS CLI のガードの導入（aws）

AWS CLI を使うリポジトリの `.claude/` に、Claude が実データを消す・ログインするのを止める設定を足す。テンプレートはコピーせず、**足りない行だけを、承認を得てから足す**。

- 外へ書き込むもの：承認を得た `.claude/settings.json` の deny と、`.claude/hooks/guard-destructive.sh` の `patterns` への追記
- 人がすること：追記の承認、AWS へのログインと削除のコマンドの実行、コミット。フックは `bash` と `jq` を使う

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/references/init-repo-first.md` | 手順 1 の最初 |
| `${CLAUDE_PLUGIN_ROOT}/skills/aws/settings-additions.md` | 手順 2・3 |
| `${CLAUDE_PLUGIN_ROOT}/skills/aws/README.md` | 止まる範囲・除外したものを確かめるとき |

## 想定している引数

引数は受け取らない。

## 手順

### 1. 現状を確かめる

`init-repo-first.md` で土台の有無を確かめ、`.claude/settings.json` と `.claude/hooks/guard-destructive.sh` を読む。

### 2. 足す行を差分で示して承認を得る（必須）

`settings-additions.md` の行のうち、まだ無いものを差分で示し、承認を得る。すべてあれば、何も変えずに手順 4 へ進む。

### 3. 足す

承認を得た行を足す。ほかのキー・行と書式は変えない。ファイルが無いときは、`settings-additions.md` の「ファイルが無い場合」に従う。

### 4. 止まる範囲を伝える

足した行と、次の点を伝える。

- deny は S3 の削除・移動、`aws configure`、ログイン、認証情報のファイルの読み取りを拒否する。読み取りの `aws configure list` も拒否する
- `--profile` などのオプションを挟んだ形と、ほかのサービスの `delete-*`・`terminate-*` は、拒否せず、実行前の確認になる
- `bash -c` を経由した実行は deny では止まらない。フックは `bash` の無い環境では動かない

## 禁止事項

- 承認なしに、`.claude/settings.json` とフックを書き換えない
- 既存の deny・`patterns` の行を、消さない・書き換えない
- `.claude/settings.json`・`guard-destructive.sh` が無いときに、新しく作らない
- `aws` のコマンドを実行しない。認証情報と実際のリソースに触れるため、人が実行する
- コミットしない（コミットは人が行う）
