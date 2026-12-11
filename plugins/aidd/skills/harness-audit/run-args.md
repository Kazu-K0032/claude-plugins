# Workflow に渡す引数（harness-audit）

手順 6 で `harness-audit-run` に渡す `args` の形を決める。

```json
{
  "files": [{ "path": "README.md", "bytes": 1820 }, { "path": "docs/README.md", "bytes": 940 }],
  "principles": "<harness-principles.md の本文>",
  "scope": { "kind": "diff", "base": "origin/develop", "total": 312 },
  "confirmed": true
}
```

- `scope.kind` は `all`・`diff`・`dir`。差分なら `base` に比べた先、パスなら `paths` にパスの配列を入れる。`total` は全体の件数。手順 5 で「markdown だけ」を選んだときは `markdownOnly` を `true` にする
