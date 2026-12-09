# Workflow に渡す args（code-audit）

手順 6 で、Workflow（`code-audit-run`）に渡す `args` を作るときに読む。`args` は JSON の値のまま渡す（文字列にしない）。

```json
{
  "files": [{ "path": "src/app.js", "bytes": 1820 }, { "path": "docs/specs/app.md", "bytes": 940 }],
  "viewpoints": "<viewpoints.md の本文>",
  "scope": { "kind": "diff", "base": "origin/develop", "total": 312 },
  "confirmed": true,
  "logs": ["logs/app.log"],
  "logsConsent": true
}
```

| キー | 入れるもの |
| --- | --- |
| `files` | 手順 3 の一覧。文書も入れる。Workflow が `DOC_EXT` で分ける |
| `viewpoints` | `viewpoints.md` の本文をそのまま |
| `scope` | `kind` は `all`・`diff`・`dir`。差分なら `base`、パスなら `paths`、`total` に全体の件数を入れる |
| `confirmed` | 手順 5 で利用者が続けると選んだときだけ `true`。見込みの確認を飛ばした実行を止めるため |
| `logs` | `--logs` のとき、`log-check.md` の「ログを列挙する」で作った一覧。承認が無ければ入れない |
| `logsConsent` | 手順 5 で、ログを読ませると利用者が選んだときだけ `true`。Workflow は、`true` でなければ `logs` を読まない。ログの中身がモデルに送られるため、二重に止める |
