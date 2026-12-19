# 監査が止まったとき（code-audit）

手順 8 で、Workflow の戻り値に `stopped` があったとき・途中で止まった段があったときに読む。手順 6 の Workflow が、戻り値を返さずに止まったときにも読む。ブラウザでの確認が止まったときは、`browser-check.md` の「止めるとき」に従う。Workflow が使えないときは `workflow-unavailable.md`、差分が使えないときは `audit-scope.md` の「差分が使えないとき」に従う（どちらも `SKILL.md` の「参照ファイル」の表にあるパス）。

## 監査の前に止まったとき

戻り値に `stopped` があれば、監査の前に止まっている。指摘が 0 件だったとは伝えず、理由と次の手だけを伝えて終わる。

| `stopped` | 伝えること |
| --- | --- |
| `not-confirmed` | 確認の印が渡っていない。手順 6 の `confirmed` を確かめて呼び直す |
| `no-files` | 対象が渡っていない。手順 3 の一覧を確かめて呼び直す |
| `no-code` | 範囲が文書だけで、検査するコードが無い。手順 2 で範囲を選び直す |
| `no-viewpoints` | 観点が渡っていない。手順 6 で `viewpoints.md` の本文を `viewpoints` に入れて呼び直す |
| `no-candidates` | `--verify` の JSON に、検証できる候補が無い。JSON のパスと中身を確かめる |
| `load-failed` | `--verify` の JSON の読み出しが止まった。候補が無いとは限らないため、同じ指定で呼び直す |
| `too-many-agents` | 対象が多すぎる。手順 5 で「範囲を選び直す」を選び、差分かパスに絞って呼び直す |
| `map-failed` | システムの地図を作る段が止まった。呼び直す |
| `cases-failed` | ケースを洗い出す段が止まった。呼び直す |
| `recheck-needs-diff` | `--recheck` が `--diff` なしで渡った。`/aidd:code-audit --diff --recheck <レポート>` で呼び直す |
| `recheck-no-findings` | 前回のレポートに、確かめる指摘が無い。`code-audit` のレポートのパスかを確かめる |
| `recheck-load-failed` | 前回のレポートの読み出しが止まった。指摘が無いとは限らないため、同じ指定で呼び直す |

## 途中で止まった段があったとき

戻り値の `notInspected`・`failed`・`unverified`・`skipped`・`sweep.stopped` のどれかが 0 でないか、`recheck.unknown` があるか、`groupStopped` が `true` なら、件数を伝え、次に実行するコマンドを示す。その分は見ていないため、不具合が無かったとは限らない。

| 戻り値 | 伝えること |
| --- | --- |
| `notInspected`・`notInspectedFiles` | 検査の段で止まったファイルの件数とパス |
| `failed`・`failedFiles` | 検証の段で止まった候補の件数と、そのファイルのパス |
| `unsaved` | エージェント数の上限で、JSON に残せなかった候補の件数（重大度の低いものから外れる） |
| `unverified`・`unverifiedFile` | 検証していない候補の件数と、残した JSON のパス。検証の枠を超えた分と、同じ型の探索の束ごとの上限を超えた分（`sweep.unverified`） |
| `groupStopped` | 原因の束にまとめる段が止まったこと。指摘は 1 件ずつの束になり、同じ型の箇所は探していない |
| `sweep.stopped` | 同じ型の探索が止まった束の数（束の名前はレポートの注記にある）。その束の同じ型の箇所は、探していない |
| `recheck.unknown` | 直ったか確かめられなかった前回の指摘の番号。直ったとは限らないため、今のコードを人が確かめるか、同じ指定で呼び直す。内容を読めたものは、今回の指摘にも残る。B で始まる番号（ブラウザで見つけた指摘）は、`--urls` を付けて測り直す |

- `notInspectedFiles` と、`unverifiedFile` が `null` のときの `failedFiles` にパスがあれば、合わせて重複を除き、そのパスだけを範囲にした再実行を案として示す（例：`/aidd:code-audit src/a.js src/b.js`）。全体をやり直すより、費用と時間が少なく済むため
- `unverifiedFile` があれば、`/aidd:code-audit --verify <unverifiedFile>` を示す。検査をやり直さずに、残った候補（検証が止まった分を含む）だけを検証できるため
- `mode` が `audit` で、`groupStopped` が `true` か `sweep.stopped` が 0 でなければ、今回と同じ指定で監査し直すコマンドを示す（例：`/aidd:code-audit --diff`）。`--verify` では、同じ型を探さないため
- `unverified` が 0 でないのに `unverifiedFile` が `null` なら、候補の中身を残せなかったことを伝え、範囲を分けて呼び直すよう勧める（例：ディレクトリごと）
- `--verify` のときは、上のファイルを指定した再実行と、範囲を分ける案は出さない。`skipped` か `unsaved` が 0 でないか、検証できていない候補があるのに `unverifiedFile` が `null` なら、元の JSON で `--verify` を呼び直す案を足す。読み出せなかった・残せなかった候補は、元の JSON にだけあるため
- `skipped` が 0 でなければ、`--verify` の JSON の形が合わないか読み出せず、検証しなかった件数を伝える
- 範囲を絞る案には、範囲の外のファイルは同じ型の探索でしか見ないことを添える

## Workflow が戻り値を返さずに止まったとき

利用上限・接続の切断・セッションの中断で、戻り値を返さずに止まることがある。最初から呼び直さずに、手順 6 で控えた実行の ID で再開する。終わったエージェントの結果を使い回せて、費用と時間が少なく済むため。呼び方は、`audit-usage.md`（`SKILL.md` の「参照ファイル」の表にあるパス）の「再開」に従う。

1. 利用上限で止まったときは、リセットの時刻を伝え、その後に続けるかを聞く
1. 同じセッションで、同じ `name`（か `scriptPath`）と同じ `args` に、`resumeFromRunId` を足して呼ぶ。`args` を変えると、結果を使い回せないため。前の実行がまだ動いていれば、先に `TaskStop` で止める
1. 呼ぶ順が前の実行と変わった所から後は、動かし直す。全部を使い回せるとは限らないことを伝える
1. 実行の ID が無い・別のセッションなら、再開できない。手順 4 の見込みを示し直して、最初からやり直すかを聞く
1. 再開した実行が終わったら、手順 7 から続ける
