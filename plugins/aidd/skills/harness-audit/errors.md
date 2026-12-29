# 監査が止まったとき（harness-audit）

手順 7 で Workflow の戻り値に `stopped` があったとき・途中で止まった段があったとき・レポートを書けなかったときに読む。Workflow が使えないときは `workflow-unavailable.md`、差分が使えないときは `audit-scope.md` の「差分が使えないとき」に従う（どちらも `SKILL.md` の「参照ファイル」の表にあるパス）。

## 監査の前に止まったとき

手順 7 で、Workflow の戻り値に `stopped` があれば、監査の前に止まっている。指摘が 0 件だったとは伝えず、理由と次の手だけを伝えて終わる。

| `stopped` | 伝えること |
| --- | --- |
| `not-confirmed` | 確認の印が渡っていない。手順 6 の `confirmed` を確かめて呼び直す |
| `no-files` | 対象が渡っていない。手順 3 の一覧を確かめて呼び直す |
| `too-many-agents` | 対象が多すぎる。手順 5 で「範囲を選び直す」を選び、差分かパスに絞って呼び直す |
| `rubric-failed` | チェックリストを作る段が止まった。呼び直す |

## 途中で止まった段があったとき

手順 7 で、戻り値の `failed`・`notInspected`・`detectFailed`・`uncheckedMissing` のどれかが 0 でなければ、件数を伝え、再実行を勧める。その分は見ていないため、指摘が無かったとは限らない。

| 戻り値 | 伝えること |
| --- | --- |
| `notInspected`・`notInspectedFiles` | 検査の段で止まったファイルの件数とパス |
| `failed`・`failedFiles` | 検証の段で止まった候補の件数と、そのファイルのパス |
| `detectFailed` | 止まった横断の突合の段の数 |
| `uncheckedMissing` | 反証できなかった仕組みの欠けの数。欠けているかを人が確かめる |

- `notInspectedFiles` と `failedFiles` のどちらかにパスがあれば、2 つを合わせて重複を除き、そのパスだけを範囲にした再実行を案として示す（例：`/aidd:harness-audit docs/a.md plugins/b.md`）。全体をやり直すより、費用と時間が少なく済むため
- 案には、範囲を絞ると、範囲の外のファイルとの値の矛盾・重複は見えないことを添える
- `detectFailed` だけが 0 でないときは、パスでは絞れない。前回と同じ範囲での再実行を勧める

## レポートだけ書けなかったとき

戻り値の `file` が `null` でも、`findingsFile` にパスがあれば、確定した指摘は残っている。監査をやり直さずに、レポートだけを組み立てる。

1. `node "<audit-report.js のパス>" "<findingsFile>"` を実行する。スクリプトのパスは、`SKILL.md` の「参照ファイル」の表にある
1. `レポート:` の行が出たら、そのパスを伝えて、手順 7 を続ける
1. `失敗:` の行が出たか、実行できなければ、理由と `findingsFile` のパスを伝える。指摘が多いと写し切れないため、レポートを手で組み立てない

`findingsFile` も `null` なら、同じ `args` と、止まった実行の ID（`resumeFromRunId`）で呼び直すかを聞く。終わったエージェントの結果を使い回し、止まった所から後だけを動かし直せるため。
