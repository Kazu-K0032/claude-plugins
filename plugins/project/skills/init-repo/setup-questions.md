# 導入時に聞くこと

`init-repo` の手順 2 で、導入計画と一緒に聞くことと、選ばれた内容を手順 3・5 で当てる方法。聞くのは、導入先によって答えが変わり、Claude が決められないことだけにする。引数の補足（`環境は Windows と macOS`・`pnpm を使う` など）で答えが分かっていれば、その問いは聞かず、どう読んだかを計画に書く。

- [想定する環境](#想定する環境)
- [docs のフォルダ](#docs-のフォルダ)
- [テスト戦略](#テスト戦略)
  - [戦略ごとの「テストの層」の表](#戦略ごとのテストの層の表)
- [パッケージマネージャー](#パッケージマネージャー)
- [ドラフトの PR での検査](#ドラフトの-pr-での検査)
  - [pr-checks.yml の書き換え](#pr-checksyml-の書き換え)
  - [github-actions.md の書き換え](#github-actionsmd-の書き換え)

## 想定する環境

フックは `bash` と `jq` で動く。Claude Code は、Windows で Git Bash が無いと、フックのコマンドを PowerShell で動かす（[フック](https://code.claude.com/docs/en/hooks) の `shell`）。そのため、`bash .claude/hooks/...` が起動できず、ガードも編集後の Lint も動かない。チームが使う環境を聞き、環境ごとに要る道具を計画に示す。

1. `AskUserQuestion`（`multiSelect: true`）で、想定する環境を聞く。選択肢は「Windows」「WSL」「macOS」「Linux」にし、今の環境を先頭に置いて「（推奨）」を付ける
1. 今の環境で、`bash --version` と `jq --version` を動かし、道具があるかを確かめる。無ければ、下の表の入れ方を計画に示す。道具は人が入れる
1. 選ばれた環境ごとに、要る道具と入れ方を、下の表から計画に示す

| 環境 | 要る道具 | 入れ方 |
| --- | --- | --- |
| Windows | Git for Windows（Git Bash）・jq | Git for Windows は [Claude Code の導入](https://code.claude.com/docs/en/setup) の案内に従う。jq は `winget install jqlang.jq` |
| WSL・Linux | jq | Debian・Ubuntu は `sudo apt-get install jq`。ほかは [jq の入手](https://jqlang.org/download/) |
| macOS | jq | `brew install jq` |

- フックは、環境に関係なく bash の形で配り、PowerShell 版は配らない（#273）。2 つの版を保守すると、片方だけが直されて守りがずれるため
- `settings.json` の deny は、環境に関係なく `Bash(...)` と `PowerShell(...)` を組で残す。Windows の Claude Code は、Bash と PowerShell のどちらのツールでもコマンドを動かすため
- Windows で Git Bash を入れないと決めたときは、フックが動かないことを計画に書き、それでも入れるかを確かめる

## docs のフォルダ

`docs/` の `specs/`・`architecture/`・`strategies/`・`adr/`・`runbook/` のうち、導入先に無く、範囲の引数で外されていないものを、入れるかを聞く。導入先にあるフォルダは聞かず、`SAME`・`DIFF` の扱いに従う。`runbook/` は雛形を配らないが、`CLAUDE.md` と `docs/README.md` が指すため聞く。

1. `AskUserQuestion`（`multiSelect: true`）で、入れるフォルダを聞く。1 問の選択肢は 4 つまでのため、「`specs/`・`architecture/`・`strategies/`」と「`adr/`・`runbook/`」の 2 問に分ける。聞くフォルダが 1 つだけの問いは、「入れる / 入れない」の単一選択にする
1. どのフォルダにも「（推奨）」を付ける。どれも土台の設計思想（[P6](https://github.com/Kazu-K0032/claude-plugins/blob/main/docs/policies/p06-common-template.md)）に入るため
1. 各選択肢の説明に、フォルダの役割（`template-inventory.md` の「要否の判定」）と、入れないときに外す参照（`template-inventory.md` の「依存関係」）を短く添える
1. 入れないと選ばれたフォルダは、手順 3 の `--only` から外す。外す参照を計画に並べて承認を得て、手順 3 のコピーの後に外す
1. 外す参照が `DIFF` のファイル（既存の `CLAUDE.md` など）にあるときは、手順 4 のマージで、その行を足さない

## テスト戦略

`docs/strategies/test-strategy.md` が `NEW` のときだけ、「テストの層」に使う戦略を聞く。

1. `AskUserQuestion` で聞く。選択肢は、下の 3 つの戦略と「使わない（`TODO:` のまま）」にする。説明には、各戦略の「向いている場面」を書く
1. 推奨は付けない。どの戦略が合うかは、作るものの形（画面が中心か・サービスが多いか）で変わり、Claude が決めることではないため
1. 戦略が選ばれたら、手順 3 のコピーの後に、`test-strategy.md` の「テストの層」の節にある `TODO:` 行の次の表を、下のその戦略の表に差し替える。表の上に、戦略の名前と出典を 1 行で書く。「使わない」なら、何も変えない
1. ファイルの名前は変えない（[P10](https://github.com/Kazu-K0032/claude-plugins/blob/main/docs/policies/p10-template-lifecycle.md) の Q&A）。差し替えた表の「対象」の `TODO` は、利用者が埋める

| 戦略 | 考え方 | 向いている場面 | 出典 |
| --- | --- | --- | --- |
| テストピラミッド | 速い単体テストを最も多くし、画面を通す広いテストを最も少なくする | 単体で確かめやすいロジックが多いもの | [TestPyramid](https://martinfowler.com/bliki/TestPyramid.html)（Martin Fowler。Mike Cohn が 2009 年の書籍で広めた） |
| テスティングトロフィー | 静的な検査を土台にし、結合テストを最も厚くする。テストが実際の使われ方に近いほど、確信が得られるとする | JavaScript・TypeScript の画面のアプリ | [The Testing Trophy and Testing Classifications](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications)（Kent C. Dodds） |
| テストハニカム | サービス単位の結合テストを中心にし、ほかのシステムの正しさで結果が変わるテストを最も少なくする | マイクロサービス（難しさが、サービス同士のやり取りにあるもの） | [Testing of Microservices](https://engineering.atspotify.com/2018/01/testing-of-microservices)（Spotify） |

量の目安に数値（割合）は書かない。出典の図は形を示すだけで、決まった割合を定めていないため。

### 戦略ごとの「テストの層」の表

差し替える表は、上の層から下の層の順に並べる。

テストピラミッド：

| 層 | 確かめること | 量 | 対象 |
| --- | --- | --- | --- |
| UI・E2E | 画面を通した利用者の操作の流れが、最後まで通るか | 最も少なく | TODO |
| サービス | 画面を通さず、サービスの層（API など）を通して、機能が動くか | 中くらい | TODO |
| 単体 | 関数・モジュールが、入力に対して決めた結果を返すか | 最も多く | TODO |

テスティングトロフィー：

| 層 | 確かめること | 量 | 対象 |
| --- | --- | --- | --- |
| E2E | 利用者と同じように画面を操作し、アプリが動くか | 少なく | TODO |
| 結合 | 複数の部品を組み合わせて、正しく動くか | 最も厚く | TODO |
| 単体 | 1 つの関数・部品が、単独で正しく動くか | 結合より少なく | TODO |
| 静的 | 型の検査・Lint で、書き間違いを動かす前に見つけられるか（`lefthook.yml` の `claude-edit`） | 土台 | TODO |

テストハニカム：

| 層 | 確かめること | 量 | 対象 |
| --- | --- | --- | --- |
| 統合されたテスト | ほかのシステムとつないだ状態で動くか（結果が、ほかのシステムの正しさで変わる） | 最も少なく | TODO |
| 結合 | サービスを 1 つ立ち上げ、外との境目（API・データベースなど）を通して、正しく動くか | 最も多く | TODO |
| 実装の詳細のテスト | 独立していて、中に固有の複雑さを持つ部分が、正しく動くか | 少なく | TODO |

## パッケージマネージャー

`package.json` がある導入先で、lefthook や Lint・整形のツールを Node のパッケージで入れるとき（`tooling.md` の「入れ方を決める」）に聞く。

1. 使っているものを、導入先の手がかりから探す。`package.json` の `packageManager`（例：`pnpm@9.0.0`）を先に見て、無ければ lock ファイル（`package-lock.json` は npm、`yarn.lock` は yarn、`pnpm-lock.yaml` は pnpm）を見る
1. `AskUserQuestion` で、「npm」「yarn」「pnpm」から聞く。見つかったものを先頭に置き、「（推奨）」を付ける。lock ファイルと違うものを使うと、lock ファイルが 2 つになり、チームで入る版がずれるため。手がかりが無ければ、Node に同梱される npm を先頭にする
1. yarn が選ばれたら、`yarn --version` で版を確かめる。2 以降なら、`.yarnrc.yml` の `nodeLinker` も見る。書いていなければ、既定の `pnp` として扱う。入れ方と `lefthook.yml` の `run` の書き方が、Yarn 1・Yarn 2 以降・PnP で違うため（`tooling.md`）
1. 選ばれたものを、手順 2 の計画（ツールの入れ方）と、手順 5（`lefthook.yml` の `run` と「動くかを確かめる」）に使う

## ドラフトの PR での検査

`.github/workflows/pr-checks.yml` が `NEW` で、今回の実行でコピーする（範囲の引数などで外していない）ときだけ、ドラフトの PR で検査を動かすかを聞く。テンプレートの `pr-checks.yml` は、ドラフトの PR でも `opened`・`synchronize` のたびに動き、GitHub Actions の無料枠（実行時間）を使うため。`DIFF`・`SAME` のときは聞かず、書き換えない。`DIFF` のマージの結果は人が選ぶもので、後から書き換えないため。

1. 引数の補足で答えが分かれば、聞かずに計画に書く。`ドラフトでは動かさない` は「すべて動かさない」、`ドラフトでも secret-scan は動かす` は「`secret-scan` だけ動かす」と読む
1. `AskUserQuestion` で、下の 3 つから聞く。推奨は付けない。無料枠を使い切るかは、契約・PR の数・公開か非公開かで変わり、Claude が決められないため
1. 説明の終わりに、ドラフトを `GITHUB_TOKEN` で解除する自動化（bot など）があると、動かさない側では解除しても検査が動かず、飛ばしたジョブの成功が残ったままマージできることを書く。`GITHUB_TOKEN` で起きたイベントは、新しいワークフローを起動しないため（[GITHUB_TOKEN](https://docs.github.com/en/actions/concepts/security/github_token)）。その場合は、人が解除するか「動かす」を選ぶ
1. 「すべて動かさない」「`secret-scan` だけ動かす」が選ばれたら、手順 3 のコピーの後に、下の書き換えを `pr-checks.yml` と `.claude/rules/github-actions.md` に当てる。`pr-checks.yml` をコピーしなかったときは、どちらも書き換えない。「動かす」なら、何も変えない
1. `github-actions.md` は、状態で当て方を変える。規約が前のままだと、後でワークフローを直すときに規約に合わせて戻され、解除しても検査が動かなくなるおそれがあるため
   - `NEW`：コピーしたら当てる。コピーしなければ、何もしない
   - `SAME`：差し替える行を導入計画に書き、承認を得てから当てる
   - `DIFF`：手順 4 の扱いが決まった後に、差し替える行を示し、承認を得てから当てる
   - 引数で据え置くと指定されたとき（`--keep-existing` など）は当てない。前からある規約に当てなかったときは、手順 6 で食い違いを伝える（`after-install.md`）

| 選択肢 | 説明に書くこと |
| --- | --- |
| 動かす | ドラフトの間も、すべての検査が動く。問題は早く見つかるが、push のたびに実行時間を使う |
| すべて動かさない | ドラフトの間は、どの検査も動かさず、解除したときと後のコミットで動かす。実行時間を最も節約できるが、混入した秘密・誤字・ワークフローの問題は、解除するまで見つからない |
| `secret-scan` だけ動かす | ドラフトの間は、シークレットスキャンだけを動かす。秘密の混入はすぐ見つかるが、スペルチェックとワークフローの検査は、解除するまで動かず、節約はその分だけになる |

`if` で飛ばしたジョブは、GitHub が成功と報告する（[Using conditions to control job execution](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions)）。ドラフトの PR はマージできず、解除すると検査が動くため、検査を飛ばしたまま取り込まれない。例外は `GITHUB_TOKEN` で解除した場合で、検査が動かず、飛ばしたジョブの成功が残ったままマージできる。

### pr-checks.yml の書き換え

1. `pull_request` の `types` に `ready_for_review` を足し、`[opened, reopened, synchronize, ready_for_review]` にする。`branches` は変えない。解除したときに検査を動かすため
1. 「すべて動かさない」は全ジョブに、「`secret-scan` だけ動かす」は `secret-scan` 以外の全ジョブに、`if: ${{ github.event.pull_request.draft == false }}` を付ける。`jobs:` の下のジョブを、ファイルから数えて付ける。名前を並べて当てると、ジョブが増えたときに漏れるため
1. `if` は、各ジョブの `runs-on` の前に置く

### github-actions.md の書き換え

「トリガーを決める場合」の `pull_request` の行を、次に差し替える（行が無ければ足す）。書き換えた `pr-checks.yml` と規約が食い違わないようにするため。

```markdown
- `pull_request` は要る `types` だけに絞る。コードの検査なら `[opened, reopened, synchronize, ready_for_review]`（`closed` 等の不要なトリガーを除外）。ドラフトの PR では、ジョブに `if: ${{ github.event.pull_request.draft == false }}` を付けて飛ばし、解除したとき（`ready_for_review`）に動かす。GitHub Actions の実行時間を節約するため
- `push` でも動くワークフローで、ドラフトの PR を飛ばすときは、`if: ${{ github.event_name != 'pull_request' || github.event.pull_request.draft == false }}` にする。`push` のときに飛ばさないため
```

「`secret-scan` だけ動かす」のときは、1 行目の終わりに「ただし、シークレットスキャンはドラフトでも動かす。秘密の混入を早く見つけるため」を足す。

## 保守

- `SKILL.md` の `allowed-tools` の `Bash(bash --version)`・`Bash(jq --version)`・`Bash(yarn --version)` は、この文書の問いで、道具があるかと版を確かめるためのもの。読み取りだけに絞るため、完全一致で入れる（[P1](https://github.com/Kazu-K0032/claude-plugins/blob/main/docs/policies/p01-operation-boundary.md) の「確認なしで任せる操作」）
- 戦略の説明と「テストの層」の表は、出典の記事に書かれたことだけで書く。戦略を足すときも、出典を確かめてから足す
