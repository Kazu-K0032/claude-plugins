# 報告すること（code-audit）

手順 8 で、Workflow の戻り値と、ブラウザでの確認の結果から、何を伝えるかを決めるときに読む。戻り値に `stopped` があるときは、先に `errors.md` に従う。

- レポートと、確定した指摘の `_findings.json`（戻り値の `findingsFile`）、あれば `_groups.md`（`groupsFile`）・`_unverified.json`（`unverifiedFile`）のパス。前後は、半角スペースか改行で区切る（規約は `aidd` の `README.md` の「出力先のパスは、前後を区切って伝える」）
- 範囲（差分なら比べた先と根拠）と、範囲の外は同じ型の探索でしか見ていないこと（`sweep.groups` から `sweep.stopped` を引いた数が 0 なら、見ていないこと）。`sweep.overLimit` が 0 でなければ、上限を超えて探していない束の数も伝える
- 「上位のディレクトリごとに分ける」（`estimate.md`）で絞ったときは、選ばなかったディレクトリは検査していないことと、次に実行するコマンド（例：`/aidd:code-audit lib test`）。差分を分けたときは、`/aidd:code-audit --diff` でもう一度分けて、残りを選ぶよう伝える
- モデルと effort（戻り値の `models`）
- 検査したコードの数・洗い出したケースの数・候補の数・検証で落とした数・確定した指摘の数（うち要確認）・原因の束の数（`groups`）・同じ型の探索で確定した数（`sweep.confirmed`）。`--verify`（`mode` が `verify`）なら、検査したコードとケースの数は伝えない
- `--recheck` のとき（戻り値の `recheck` がある）は、前回の指摘の件数と、直った・直っていない・確かめられないの件数。直っていないものと、確かめられないもの（内容を読めた分）は、今回の指摘に含まれる
- テストの方針の文書が無く、指摘に再現テストの雛形を付けていないこと（`testConventions` が `false` のとき）。`--verify` も同じ
- 検証していない候補（`unverified`・`skipped`）と、途中で止まった段（`failed`・`notInspected`・`sweep.stopped`）が 0 でないか、`groupStopped` が `true` なら、`errors.md` に従う
- `groups` が 0 でないのに `groupsFile` が `null` なら、原因の束の一覧を書けなかったこと
- `file` が `null` なら、`errors.md` の「レポートだけ書けなかったとき」に従う。それでも書けなければ、上の件数を戻り値から伝える
- `--urls` のときは、使った URL と種類（手元・手元の外）、確かめた件数・再現した件数・確かめなかった件数と理由、測ったページの数と、計測で見つけた件数（重大度ごと）
- `--verify` と `--urls` を一緒に使ったときは、`pages` が空のため、指摘は確かめたが、通信などは測っていないこと
- 監視の結果（`audit-usage.md` の「報告に書くこと」）
