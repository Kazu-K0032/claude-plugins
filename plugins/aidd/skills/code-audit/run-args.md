# Workflow に渡す args（code-audit）

手順 6 で、Workflow（`code-audit-run`）に渡す `args` を作るときに読む。`--verify` の JSON と `--recheck` のレポートを確かめるときにも読む。`args` は JSON の値のまま渡す（文字列にしない）。

```json
{
  "files": [{ "path": "src/app.js", "bytes": 1820 }, { "path": "docs/specs/app.md", "bytes": 940 }],
  "viewpoints": "<viewpoints.md の本文>",
  "scope": { "kind": "diff", "base": "origin/develop", "total": 312 },
  "reportScript": "<audit-report.js のパス>",
  "confirmed": true
}
```

| キー | 入れるもの |
| --- | --- |
| `files` | 手順 3 の一覧。文書も入れる。Workflow が `DOC_EXT` で分ける。`--verify` のときは空配列 |
| `viewpoints` | `viewpoints.md` の本文をそのまま |
| `scope` | `kind` は `all`・`diff`・`dir`。差分なら `base`、パスなら `paths`、`total` に全体の件数を入れる。差分をディレクトリで分けたときは、`paths` にそのディレクトリを入れる。`--verify` のときは入れない |
| `reportScript` | `SKILL.md` の「参照ファイル」の表にある `audit-report.js` のパス。Workflow は、確定した指摘を `_findings.json` に書いた後、このスクリプトでレポートと `_groups.md` を組み立てる。無いか動かせなければエージェントが書くが、指摘が多いと書けないことがある。`--verify`・`--recheck` でも入れる |
| `confirmed` | 手順 5 で利用者が続けると選んだときだけ `true`。見込みの確認を飛ばした実行を止めるため |
| `verify` | `--verify` のときだけ入れる（下の「`--verify` の JSON を確かめる」） |
| `recheck` | `--recheck` のときだけ入れる（下の「`--recheck` のレポートを確かめる」） |

## `--verify` の JSON を確かめる

渡された `_unverified.json` は、1 行目だけを Read する（`limit: 1`）。1 行目の `counts` が、候補の件数（`total` と重大度ごと）。

`args` には、JSON のパスだけを入れる。候補の中身は、Workflow のエージェントがファイルから読む。書き写すと、件数が多いときに渡せないため。

```json
{ "verify": { "source": "tmp/main/code-audit_20260101_120000_unverified.json" } }
```

- ファイルが無い・1 行目に `counts` が無いときは、Workflow を呼ばずに、パスと中身を確かめるよう伝えて終わる

## `--recheck` のレポートを確かめる

渡されたレポート（`code-audit_<yyyymmdd_hhmmss>.md`）が、あるかを確かめる。無ければ、Workflow を呼ばずに、パスを確かめるよう伝えて終わる。

`args` には、レポートのパスだけを入れる。前回の指摘は、Workflow のエージェントがレポートから読む。書き写すと、件数が多いときに渡せず、写し間違いも起きるため。`scope` の `kind` は `diff` にする。

```json
{ "recheck": { "source": "tmp/main/code-audit_20260101_120000.md" } }
```

- 差分の対象が 0 件でも、検査するコードが 0 件でも、`files` を空か文書だけにして Workflow を呼ぶ。文書の修正やファイルの削除だけで直した指摘も、直ったかを確かめるため。`audit-scope.md` の「0 件なら終わる」は当てない
