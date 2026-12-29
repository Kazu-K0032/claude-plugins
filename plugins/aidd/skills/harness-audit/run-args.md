# Workflow に渡す引数（harness-audit）

手順 6 で `harness-audit-run` に渡す `args` の形を決める。

```json
{
  "files": [{ "path": "README.md", "bytes": 1820 }, { "path": "docs/README.md", "bytes": 940 }],
  "principles": "<harness-principles.md の本文>",
  "scope": { "kind": "diff", "base": "origin/develop", "total": 312 },
  "reportScript": "<audit-report.js のパス>",
  "confirmed": true
}
```

- `principles` は、`harness-principles.md` の本文をそのまま入れる

- `scope.kind` は `all`・`diff`・`dir`。差分なら `base` に比べた先、パスなら `paths` にパスの配列を入れる。`total` は全体の件数。手順 5 で「markdown だけ」を選んだときは `markdownOnly` を `true` にする。Workflow は、レポートの注記に範囲と見ていないものを書くのに使う
- `reportScript` は、`SKILL.md` の「参照ファイル」の表にある `audit-report.js` のパス。Workflow は、確定した指摘を `_findings.json` に書いた後、このスクリプトでレポートを組み立てる。無いか動かせなければ 1 体のエージェントが書くが、指摘が多いと書けないことがある
- `confirmed` は、手順 5 で利用者が続けると選んだときだけ `true` にする。Workflow は、これが無い呼び出しを走らせない。見込みの確認を飛ばした実行を止めるため
