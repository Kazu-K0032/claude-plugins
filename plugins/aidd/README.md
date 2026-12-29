# aidd

AIDD（AI-Driven Development）と DocDD（Doc Driven Development）の定型作業を Skill 化したツールキット。

「仕様・判断・手順をドキュメントに残しながら進める」開発スタイルを前提にしている。Issue に着手する前に記述を確かめ、ADR で判断を記録し、PR 前にドキュメントとの食い違いを潰し、コミット・PR の下書きまでを定型化する、という流れを Skill として固めたもの。統合ブランチへマージする前には、ハーネス監査で、リポジトリ全体が設計思想に合うかを確かめる。

## 収録スキル

| スキル | 用途 |
| --- | --- |
| `/aidd:adr` | ADR（判断の記録）の作成・ステータス更新。戻しにくく、見送った案があり、理由をコードのコメントに書けない判断を対象にし、重さ（極小・簡易・詳細）を選んで書き、一覧に 1 行足す。判断が決まると Claude から作るかを聞く |
| `/aidd:issue-start` | Issue の記述を確かめて作業用のブランチを作り、計画モードで要件を詰めてから実装する。実装の後は `docs-sync` の手順で文書の追従を点検して直し、Issue の更新・コミットメッセージ・PR の下書きまで行う（コミット・push は人が行う）。`--issue-only` を付けると、ブランチと実装は行わず、要件を詰めて Issue の本文の更新だけを行う。bot の範囲を超える Issue なら、本文の冒頭に人が対応する注記を置く。`--implement-only` を付けると、Issue の確認と本文の書き換えを省き、変えるファイルの一覧の承認だけを取って実装する |
| `/aidd:pr-create` | PR 本文とレビュワー向け検証コメントの下書きを生成 |
| `/aidd:issue-pr-sync` | Issue / PR の本文（PR 本文が空なら新規作成）・タイトル・サイドバーを、現在の差分とレビュー対応に合わせて更新 |
| `/aidd:commit` | ステージ済み差分と会話の経緯から、リポジトリのコミット規約（無ければ同梱の Conventional Commits 形式の規約）に沿ったメッセージを提案（CI の失敗を直すコミットには失敗した実行の URL を、Discussion で決めたことのコミットには決めた場の Discussion を添える）。以降のコミットできる状態にも、同じ手順で `tmp.md` に書く。あわせて、内容を確かめた人が 1 回の実行で全部をコミットできるスクリプトを `tmp/<ブランチ名>/commit/` に書き、`tmp.md` の冒頭と返答で案内する（コミット・push は人が行う） |
| `/aidd:research` | 技術調査を `aidd:research` エージェントに委譲し、引用付きで回答 |
| `/aidd:ai-report` | セッションログを分析し、利用状況・トークンコスト・改善点をレポート化 |
| `/aidd:docs-sync` | ブランチ差分にドキュメントが追従しているかを点検 |
| `/aidd:harness-audit` | リポジトリが、このマーケットプレイスの設計思想と規約に合うかを、全体・差分・パスから範囲を選んで監査する。全体は init-repo からの作り直しの後や統合ブランチへのマージ前に、差分は PR の前に使う。最初にトークンを非常に多く使うことを伝えて進めるかを聞き、実行前に、件数・エージェント数・利用上限の使用率の見込みを示してもう一度聞く。確定した指摘は `_findings.json` にも残す。実行中は 5 時間枠の使用率を見て、しきい値で止める。選べば、リセットの後に自動で再開する |
| `/aidd:code-audit` | コードからシステムの地図を作り、機能ごとにケースを洗い出して、バグ・考慮漏れ・仕様や構成との食い違い・不要なコード・非効率・設計の整理・コメントと実装の食い違い・レイアウト耐性・反映経路と環境の差・対になる部品の食い違い・入力の型の網羅を、全体・差分・パスから範囲を選んで監査する。各候補を敵対的に検証し、コードやテストは実行しない。確定した指摘は `_findings.json` にも残す。原因の束にまとめて `_groups.md` に書き、束ごとに、同じ型の箇所を範囲の外も含めて全体から探して検証する。検証の枠を超えた候補と検証が止まった候補は `_unverified.json` に残し、`--verify <JSON>` でその候補だけを後から検証できる。テストの方針の文書があれば、確定した指摘に再現テストの雛形を付ける（テストのファイルは作らず、実行もしない）。`--diff --recheck <レポート>` は、前回の確定指摘が直ったかと、同じ型の箇所が残っていないかも確かめる。`--urls` にカンマ区切りで URL を付けると、動いているサーバーを Claude in Chrome で開いて指摘を確かめ、通信・表示の速さ（LCP・CLS など）・メモリ・コンソールを測って、要件の数値か一般的な基準（Core Web Vitals など）と比べる（手元の外は読むだけ。操作は手元だけで行い、API が手元の外につながる画面は手元の外として扱う）。最初にトークンを非常に多く使うことを伝えて進めるかを聞き、実行前に、件数・エージェント数・利用上限の使用率の見込みを示してもう一度聞く。検証の枠を超えうるときは、ディレクトリごとに分ける選択肢も出す。実行中は 5 時間枠の使用率を見て、しきい値で止める。選べば、リセットの後に自動で再開する。利用上限や接続の切断で止まった実行は、使い回せる分の結果を使って再開する |

同梱エージェント。

| エージェント | 用途 |
| --- | --- |
| `research` | 公式ドキュメントを調査し、引用（英語は和訳付き）で回答する |

同梱 Workflow（複数エージェントを決まった順序で動かすスクリプト）。

| Workflow | 用途 |
| --- | --- |
| `pr-review` | PR を 6 観点で並列レビューし、指摘ごとに敵対的検証して、直す箇所を high・medium・low に分け、推奨アクションを添えて出力。確定した指摘は `_findings.json` にも残す |
| `harness-audit-run` | `/aidd:harness-audit` の本体。設計思想・規約への適合、土台の仕組みの欠け、ファイル間の値の矛盾・重複記述・参照方向違反を監査する。対象の一覧・設計思想の要約・範囲（`scope`）・レポートを組み立てるスクリプトのパス（`reportScript`）・確認の印（`confirmed`）を `args` で受け取るため、スキルから呼ぶ。確認の印が無い呼び出しは走らない |
| `code-audit-run` | `/aidd:code-audit` の本体。地図・ケースの洗い出し・検査・1 件ずつの敵対的な検証・原因の束・同じ型の探索・レポートの段で動く。対象の一覧・観点（`viewpoints`）・範囲（`scope`）・レポートを組み立てるスクリプトのパス（`reportScript`）・確認の印（`confirmed`）を `args` で受け取るため、スキルから呼ぶ。前回の `_unverified.json` のパス（`verify`）を受け取ると、その候補だけを検証する。前回のレポートのパス（`recheck`）を受け取ると、差分の点検に加えて、前回の指摘が直ったかを確かめる。確認の印が無い呼び出しは走らない |

同梱フック。

| フック | 用途 |
| --- | --- |
| SessionStart（`commit-draft.js`） | 会話の冒頭で、コミットできる状態になるたびに `tmp.md` へ下書きを書く手順（`skills/commit/checkpoint-draft.md`）の場所を Claude に知らせる。環境変数 `AIDD_COMMIT_DRAFT=off` で止める |

収録は上記 10 スキル。WordPress / AWS 固有の Skillは案件リポジトリのローカルに残し、このプラグインには含めない。リポジトリへ規約一式を導入する `init-repo` は [project](../project/README.md) プラグインへ移した（`/project:init-repo`）。

## 導入

スコープ（user / project / local）は問わない。`/project:init-repo` を使うリポジトリで project スコープに入れるときは、`init-repo` の後に入れる。先に入れると、登録が書き込まれた `.claude/settings.json` と、`init-repo` がコピーするものが衝突するため。

```bash
/plugin install aidd@kazu
```

`/project:init-repo` を使わないリポジトリでも動く。スキルの文面・出力は日本語で、日本語で運用する前提にしている。

### 要る道具

| 道具 | 使うスキル | 無いとき |
| --- | --- | --- |
| Bash ツール（Windows では Git Bash） | すべて（`date`・ヒアドキュメントなど） | 動かない。PowerShell だけの環境は対象外 |
| `gh`（GitHub CLI。ログイン済み） | `issue-start`・`issue-pr-sync`・`pr-create`・`pr-review`・`docs-sync`・`harness-audit`・`code-audit` | Issue・PR を読めない |
| Node.js | `issue-start`・`issue-pr-sync`・`pr-create`・SessionStart フック・`harness-audit`・`code-audit`（利用上限の監視・レポートの組み立て）・`pr-review`（書いた JSON の確かめ） | 本文の文字数を数えずに進む。フックは何もせず、下書きは `/aidd:commit` を打った会話でだけ続く。監査は、使用率を示さず、監視と自動の再開なしで続ける。レポートはエージェントが書くため、指摘が多いと書けないことがある。監査と `pr-review` は、書いた JSON を読み戻さず、行の数で確かめる |
| `config:setup-global` のステータスライン | `harness-audit`・`code-audit`（利用上限の監視） | 使用率の値が無く、監視と自動の再開なしで続ける。報告に書く |
| Python 3.9 以上 | `ai-report` | 集計できない |
| Claude in Chrome | `code-audit` の `--urls` | 実行の前に分かる。直してやり直す・ブラウザなしで続ける・範囲を選び直す・中止から選ぶ。片方の URL だけつながらなければ、つながる側だけで続けることも選べる |
| bash 4.4 以上・perl・awk | `docs-sync`（`issue-start` の点検も） | 足りないと止まる。macOS 標準の bash 3.2 も止まる |
| `sh` | `commit`（`issue-start` も） | シンボリックリンクを確かめられず止まる |
| bash（人の手元。Windows では Git Bash） | `commit` が書く一括コミットのスクリプト（`issue-start` も） | 一括ではコミットできない。`tmp.md` の手順でコミットする。WSL の bash では、本体のパス（`C:/…`）を読めず、コミットせずに止まる |

下書きとレポートは `tmp/` と `tmp.md` に書く。`.gitignore` に入れなくても動くが、入れるとコミットに混ざらない。`init-repo` は入れて配る。

同梱の Workflow（`pr-review` など）は、Claude Code の動的ワークフロー（dynamic workflows）で動く。切れていると `/` の候補に出ず、`/aidd:harness-audit`・`/aidd:code-audit` も監査の前に止まる。出ないときは、`/config` の「Dynamic workflows」の行をオンにする。Pro では初期設定でオフのため。ほかに止まる設定は、[workflow-unavailable.md](references/workflow-unavailable.md) にある。Ref: [Orchestrate subagents at scale with dynamic workflows](https://code.claude.com/docs/en/workflows)

`pr-review` は、モデルと effort を段ごとに固定せず、呼んだセッションのものを引き継ぐ。使った設定は、開始時のログ・レポートの注記・戻り値に出る。どの設定で見た結果かを確かめられるようにするため。`harness-audit-run`・`code-audit-run` は段ごとに固定する（「ハーネス監査は、設計思想を物差しにし、実行前に見込みを示す」の「モデル」）。

## ディレクトリ構成

```text
aidd/
├── .claude-plugin/
│   └── plugin.json      # プラグインのマニフェスト
├── skills/              # Skill 本体（1 ディレクトリ 1 Skill）
│   ├── adr/
│   │   ├── SKILL.md
│   │   ├── _template.md        # 詳細版の雛形
│   │   ├── _template-short.md  # 簡易版の雛形（本文 10 行未満の文章を目安）
│   │   └── _template-mini.md   # 極小の雛形（題と 1〜2 文）
│   └── ...              # 各 Skill が補助ファイル・scripts/ を持つ
├── agents/              # サブエージェント定義
│   └── research.md
├── workflows/           # 複数エージェントを束ねるスクリプト
│   ├── pr-review.js
│   ├── harness-audit-run.js
│   └── code-audit-run.js
├── hooks/               # SessionStart フック
│   ├── hooks.json       # SessionStart で commit-draft.js を実行する（Node.js が無ければ何もしない）
│   ├── commit-draft.js  # 下書きの手順の場所と、初回だけのお知らせを出す（AIDD_COMMIT_DRAFT=off なら出さない）
│   └── commit-draft.md  # Claude の文脈に入れる文面
├── scripts/             # 複数の Skill が使うスクリプト
│   ├── body_length.js   # Issue・PR の本文の文字数を数える
│   ├── audit-report.js  # 確定した指摘の JSON から、レポートと原因の束の一覧を組み立てる（harness-audit・code-audit）
│   └── rate-limit-watch.js # 利用上限の 5 時間枠の使用率を読み、しきい値で止める合図と、リセットの後に再開してよいかの合図を出す（harness-audit・code-audit）
└── references/          # Skill が実行時に読む共通規約
    ├── ai-check-lines.md # PR 本文の「AI を使った確認」の欄
    ├── ask-no-answer.md # AskUserQuestion に回答が無いまま返ったときの進み方（config・project に同じ内容のコピー）
    ├── base-branch.md   # マージ先（比べるブランチ）の決め方
    ├── pr-template.md   # PR テンプレートの探し方と、規約が求める節（pr-create・issue-pr-sync）
    ├── repo-rules.md    # リポジトリの決まりの探し方（同梱の規約より優先する）
    ├── report-format.md # 点検レポート（docs-sync・pr-review・harness-audit・code-audit）の構成
    ├── audit-scope.md   # 監査の範囲の決め方と対象の列挙（harness-audit・code-audit）
    ├── workflow-unavailable.md # Workflow が使えないときの案内（harness-audit・code-audit）
    ├── audit-usage.md   # 最初の承認・利用上限の案内・実行中の監視・止めたときと再開（harness-audit・code-audit）
    ├── markdown.md      # markdownlint 準拠の書式
    ├── document.md      # SSOT・文体・構造
    ├── plain-language.md # 平易化の技法
    ├── short-body.md    # Issue・PR の本文の書き方と長さ
    ├── tmp-ignore.md    # tmp/・tmp.md の除外の確かめ方
    ├── ai-research.md   # AI 出力を引用として扱わないための規約
    └── harness-principles.md # 設計思想の要約（harness-audit の物差し）
```

## references/ とは何か

Claude Code の `.claude/rules/`（常時適用ルール）は**プラグインでは配布できない**。プラグインが持てるのは Skill・エージェント・フック・MCP サーバー等で、`rules` はその一覧に無い。

そのため、複数の Skill が共有する規約は `references/` に置き、各 `SKILL.md` の本文から明示的に読ませている。

```markdown
Markdown の書式は `${CLAUDE_PLUGIN_ROOT}/references/markdown.md` を Read し、その規約に従う。
```

`${CLAUDE_PLUGIN_ROOT}` はプラグインの実体パスに展開される。Skill 本文で展開されるため、インストール先が変わっても解決できる。

### `.claude/rules/` との違い

| | 読み込みタイミング | 役割 |
| --- | --- | --- |
| `.claude/rules/*.md` | セッション開始時・対象ファイルを開いた時に**自動** | 常時適用の制約 |
| `references/*.md` | Skill 実行時に `SKILL.md` の指示で**明示的に** | その Skill の判断基準 |

自動適用の機能は移せないため、`references/` は「Skill が使う判断基準」に限定している。

`references/` の書式・本文の長さ・文書の規約と、スキルが同梱する雛形は、作業中のリポジトリに同じ話題の決まりが無いときの既定にとどめる。リポジトリに決まりがあればそちらに従い、同梱の規約は混ぜない。リポジトリの書き方は、そのリポジトリの人が決めるため（[P6](../../docs/policies/p06-common-template.md)）。探し方は `references/repo-rules.md` にある。

常時適用したい規約（`.claude/rules/*.md`）は、[project](../project/README.md) プラグインの `/project:init-repo` などが導入先リポジトリへコピーする形で配る。コピーされて初めて自動適用の対象になる。

### 保守上の注意

`references/` の内容は、元になったプロジェクトの `.claude/rules/` と重複する。**汎用ルールはこのプラグイン側を正**とし、規約を直すときは両方を直す。

`references/` や `scripts/` のファイルには、[project](../project/README.md) や [config](../config/README.md) に同じ内容のコピーがあるものがある（プラグインをまたいでファイルを参照できないため）。片方を直したときは、もう片方も直すかを検討する。組の一覧は、このリポジトリの [duplicated-files.md](../../.claude/rules/duplicated-files.md) が管理する。

## 設計上の決めごと

### 出力先パスは固定しない

`docs/adr/` のようなパスはプロジェクトごとに違う。プラグインの設定機構（`userConfig`）は**プロジェクトの `settings.json` を読まない**仕様のため、設定値では切り替えられない。

代わりに各 Skill が「規約のパスを見る → 無ければ候補を探す → それでも無ければユーザーに聞く」の順で解決する。推測した場所には置かない（[P3](../../docs/policies/p03-check-placement.md)）。

### `allowed-tools` は出力先が固定のものだけ許可する

`tmp/<ブランチ名>/` のようにパスパターンを固定できる書き込みは `allowed-tools` に載せる。レポート・下書きの出力はここに該当する。

出力先がプロジェクトごとに変わる Skill（`adr` など）は書き込み許可を載せず、通常の許可プロンプトを通す。パターンを固定できない書き込みを白紙委任しないため（[P1](../../docs/policies/p01-operation-boundary.md)）。「ユーザー承認が前提」の Skill では、この方が意図に合う。

書き込みの許可は `Edit(<パス>)` で書く。Claude Code はファイル権限を `Edit()` と `Read()` の規則だけで判定し、`Write()` / `NotebookEdit()` / `Glob()` のパス規則は受け付けるが参照しない（起動時に警告が出る）。Ref: [Configure permissions](https://code.claude.com/docs/ja/permissions)

読み取りのコマンドも、`git diff`・`git log` のように書き込みのオプションを持つものは前方一致で載せない。`git branch --show-current` のように完全一致で書く（[P1](../../docs/policies/p01-operation-boundary.md) の「確認なしで任せる操作」）。

### 同梱スクリプトの実行は `allowed-tools` に載せない

`${CLAUDE_PLUGIN_ROOT}` が frontmatter の `allowed-tools` で展開されるかは公式に記載が無い。プラグインの実体パスはインストール先で変わるため、当てにせず通常の許可プロンプトを通す（[P1](../../docs/policies/p01-operation-boundary.md)）。

`ai-report`・`commit`・`docs-sync` の 3 スキルが同梱スクリプトを持つが、いずれもスクリプト実行の `Bash` パターンは載せていない。`commit` の `scripts/commit-batch.sh`（一括コミットの本体）は、人が実行するもので、Claude は実行しない（下の「一括コミットのスクリプトは、人が実行する」）。`issue-start` が `docs-sync` の `run-checks.sh` を動かすときも同じ。`pr-create`・`issue-start`・`issue-pr-sync` が本文を数える `scripts/body_length.js` も載せていない。

### エージェント名にプラグイン名を付けない

プラグイン由来のエージェントには、Claude Code が自動で `<プラグイン名>:` を前置する。frontmatter の `name` に自分で付けると `aidd:aidd-research` のように二重になる。

逆に Skill 側から起動するときは、接頭辞付きの識別子（`subagent_type: aidd:research`）で指定する。接頭辞なしの裸の名前は、同名のエージェントを持つ他プラグインと衝突しうるため。

### GitHub への書き込み

レビュー結果・レポートは `tmp/<ブランチ名>/` へ出力し、PR へは投稿しない。`pr-review` は移植元では `gh pr comment` で投稿していたが、このプラグインでは投稿処理を削除した。指摘を人が読み、採否を決めてから投稿するため。

GitHub に書き込むのは次の 2 つ。どこまで Claude に任せるかの線引きは [P1](../../docs/policies/p01-operation-boundary.md)。

| スキル | 外部への書き込み |
| --- | --- |
| `issue-pr-sync` | Issue / PR の本文・タイトル・サイドバーを、実態に合わせて更新する |
| `issue-start` | Issue に紐づく作業用のブランチを作り、自分を担当者に足す。決めた仕様に合わせて Issue の本文とタスクを書き換える。着手を見送ったときは、ユーザーが選べば理由をコメントする。`--issue-only` のときは、ブランチと担当者に触れず、本文の更新だけを行う。`--implement-only` のときは、本文を書き換えず、タスクのチェックだけを入れる |

`issue-start` が Issue の本文を書き換えるのは、計画モードで決めた仕様を、実装中・PR のレビュー中・後から Issue を読む人に届けるため。セッション内の報告や `tmp/`（コミットしない）では、その人たちに届かない。

どちらも `gh` の書き込み系サブコマンドを `allowed-tools` に載せず、通常の許可プロンプトを通す。`gh issue develop` は一覧の表示（`--list`）とブランチの作成が同じ前方一致になるため、一覧の表示も含めて載せない。

`issue-pr-sync`・`issue-start` の歯止め（承認を取る変更・反映前の本文を `tmp/` に残すこと・書き込む対象を限ることなど）は、各スキルの `SKILL.md` と参照ファイルが正典。PR 本文の「AI を使った確認」で、チェックを入れてよいのは、実行した本人の `/aidd:issue-pr-sync` の行と、同じ会話で Claude が実行して結果を見たコマンドの行だけ。それ以外を確かめたと判断するのは人のため（[V3](../../docs/values/v03-human-judgment.md)）。入れたときは根拠を報告に書き、人が確かめて外せるようにする。決まりは `references/ai-check-lines.md` にある。

### `issue-start` の要件の詰め方

決めることを依存関係の木にし、前提が決まった問いだけを回ごとにまとめて聞く。考え方は [mattpocock/skills の grilling](https://github.com/mattpocock/skills/blob/main/docs/productivity/grilling.md) を参考にした。別のプラグインのため呼び出さず、手順に書き込んでいる（[P5](../../docs/policies/p05-standalone-plugin.md)）。

### ブランチ名の `/` は `-` に置き換える

`tmp/<ブランチ名>/` への出力の規則（スキル名のサブディレクトリ・作業ファイルの置き場所）は [P4](../../docs/policies/p04-tmp-output.md) に従う。`allowed-tools` の書き込み先は、1 階層だけに当たる `tmp/*/` で書く。サブディレクトリに書くスキルは、`tmp/*/<スキル名>/` と 2 階層を書く。

ワークフローは、`/` のほかの記号も `-` に置き換える（英数字・`.`・`_`・`-` と、日本語など ASCII の外の文字は残す）。書き出し先のパスを Bash のコマンドに入れるため、`$( )` や `;` の入った名前のブランチを手元に取り込んでレビューすると、名前の一部がコマンドとして動くからである。

ワークフロー（`.js`）にはこの README を読ませにくい。そのため、各スキル・ワークフローにも同じ 1 文を書いている。規約を変えるときは、次の箇所もそろえて直す。

- `skills/` の `ai-report`・`code-audit`・`commit`・`docs-sync`・`harness-audit`・`issue-pr-sync`・`issue-start`・`pr-create` の `SKILL.md`
- `skills/ai-report/scripts/analyze.py` の `out_dir()`
- `workflows/` の `pr-review.js`・`harness-audit-run.js`・`code-audit-run.js`
- `project` の `init-repo` が配る `.claude/rules/tmp-output.md`（このリポジトリの `.claude/rules/tmp-output.md` と組）。サブディレクトリに書くスキルを増やす・改名するときも直す

### `tmp/` の除外が無くても書き、利用者に伝える

`tmp/`・`tmp.md` に書くスキルは、書く前に `.gitignore` で除外されているかを確かめる。除外が無くても止めずに書き、足すと混ざらないと伝える。既にある `tmp.md` は、上書きの前に聞く。`.gitignore` は利用者が直す。手順は `references/tmp-ignore.md` にある。

`tmp/` に書くスキル・ワークフローを足すときは、この確かめも入れる。ワークフローは `references/` を読めないため、`pr-review.js` は Context の段で確かめ、戻り値の `tmpNote` で伝える。

### 区切りごとの下書きは、SessionStart フックで促す

`/aidd:commit` を一度打った会話でも、次の修正を終えたとき、利用者が打ち直すまで下書きが書かれなかった。そこで、コミットできる状態（1 つの目的の変更を終え、確かめが通った状態）になるたびに、Claude が `tmp.md` に下書きを書くようにした。コミットと push は、これまでどおり人が行う（[P1](../../docs/policies/p01-operation-boundary.md)・[V3](../../docs/values/v03-human-judgment.md)）。

- 手順の本体は `skills/commit/checkpoint-draft.md` の 1 か所に置く。`commit` の `SKILL.md` の「以降の区切り」の節が、`/aidd:commit` を呼んだ会話の以降の区切りを指し、`hooks/commit-draft.js` が、会話の冒頭で同じファイルの場所を Claude に知らせる
- フックを SessionStart にしたのは、出力がそのまま Claude の文脈に入るため。Stop フックは毎ターン発火して作業に割り込むため採らない（`config` の `plugin-feedback` も、同じ理由で SessionStart にしている）
- フックは文字列を渡すだけで、スキルは呼べない。`commit` は `disable-model-invocation: true` のままにし、#43 の決めを変えない。そのため、フックは手順のファイルの場所を渡し、Claude がそのファイルを読む
- ステージは、基本は Claude が `git add <ファイル>` で、その区切りで直したファイルだけを置く。規約か権限で止められているときは、ステージせずに作業ツリーの差分から書き、`tmp.md` に `git add` のブロックを付ける
- `allowed-tools` の許可は、スキルを呼んだターンだけで、次のメッセージで解除される。そのため、以降の区切りでは許可プロンプトが出ることがある。減らすなら、利用者が自分の `.claude/settings.local.json` の `permissions.allow` に足す
- 止めるには、環境変数 `AIDD_COMMIT_DRAFT=off` を設定する（`~/.claude/settings.json` の `env` に入れればよい）。フックは Node.js で動く。Node.js が無い環境では何もせず、下書きは `/aidd:commit` を打った会話でだけ続く
- 最初に `/aidd:commit` を打ったときの手順 1（ステージ済みが無ければ伝えて終わる）は、今のままにする

Ref: [Extend Claude with skills](https://code.claude.com/docs/en/skills)・[Hooks reference](https://code.claude.com/docs/en/hooks)

### 一括コミットのスクリプトは、人が実行する

複数のコミットに分けた下書きでは、利用者がコミットごとに `git add` のブロックの実行とメッセージの貼り付けをくり返していた。そこで `commit` は、コミットの数に関係なく、`tmp.md` と一緒に、順にコミットするスクリプト（`tmp/<ブランチ名>/commit/<ts>_commit.sh`）とメッセージのファイルを書き、`tmp.md` の冒頭と返答で実行するコマンドを案内する。実行するのは人で、Claude は書くだけにする（[P1](../../docs/policies/p01-operation-boundary.md)・[V3](../../docs/values/v03-human-judgment.md)）。

- 順にコミットする処理は、同梱の本体 `skills/commit/scripts/commit-batch.sh` の 1 か所に置く。`tmp/` のスクリプトには、ブランチ名・コミットの一覧・本体の呼び出しだけを書く。下書きのたびに全文を書くと、書き間違いを検査できないため。本体は、CI のテスト（`.github/scripts/test-commit-batch.sh`）で確かめる
- 本体は、始める前にブランチ・下書きを書いたときの HEAD・メッセージが `tmp.md` と同じかを照合し、違えば何もせずに止まる。`tmp.md` だけを直したときに、直す前の文でコミットされるため
- 本体は、下書きのときのステージと、コミットに入る中身も比べ、違えば何もせずに止まる。`git reset` の後に `git add` し直すため、下書きの後の編集が混ざったり、実行権限が抜けたりしても、人が気づけないため
- 済んだコミット（同じ subject のコミットがある）は飛ばし、失敗した後に同じコマンドで続きから進める。済んだのにファイルに変更が残っていれば、何もコミットせずに止まる。同じコミットが二重にできないようにするため
- 利用者がファイルの一部だけをステージしているとき、マージなどの途中のときは、スクリプトを書かない。本体の `git reset` と、ファイル単位の `git add` で、利用者の分け方が崩れるため
- Claude に実行させないため、`commit` の禁止事項に書き、`init-repo` の deny に `Bash(bash tmp/*/commit/*)`・`Bash(sh tmp/*/commit/*)`（と `PowerShell(...)` の組）を入れる。既存の `Bash(git commit *)` は、`bash <スクリプト>` には当たらないため。deny は案内と同じ形の呼び方しか止めないため、禁止事項も残す
- 書き方の細部は `skills/commit/batch-script.md` にある

### Issue 番号を省いたら、ブランチ名から取る

`pr-create`・`issue-pr-sync` は、Issue 番号を省くと、ブランチ名の `issues/<番号>-` か `hotfix/<番号>-` から番号を取る。取れなければ質問する。`issue-start` が作るブランチ名（`issues/<番号>-<説明>`）と組み合わせ、番号を調べて渡す手間を省くため。`issue-pr-sync` は Issue を直接書き換えるため、PR 本文の Issue への参照と食い違うときは、反映の前に聞く。`pr-review` も、PR 本文に Issue への参照が無ければ、ブランチ名が `issues/<番号>-` か `hotfix/<番号>-` の形のときだけ番号を取る。ほかの形なら、番号を推測せず Issue 無しでレビューする。また、`pr-review` は、手元の HEAD が PR の先頭と違えば止まる。レビューの段が手元のファイルを読むため、別のブランチのコードで判定しないようにする。

ブランチ名の形を変えるときは、次の箇所もそろえて直す。

- `skills/` の `pr-create`・`issue-pr-sync` の `SKILL.md` と、`issue-start` の `branch-setup.md`
- `workflows/` の `pr-review.js`
- `project` の `init-repo` が配る `.claude/rules/branch.md`（このリポジトリの `.claude/rules/branch.md` と組）

### Issue・PR の本文は、冒頭の概要を 300 文字以内にする

`pr-create`・`issue-start`・`issue-pr-sync` は、リポジトリに本文の決まりが無ければ、本文の冒頭の概要（最初の節）を 300 文字以内で書き、`scripts/body_length.js` で数える。概要より後の節は上限なしで、Issue は種類（バグ修正・新機能・文書や版の更新）で詳しく書く節を変える。長い本文の全体は読まれなくても、冒頭は読まれるため（[P8](../../docs/policies/p08-short-body.md)）。上限・数え方・書き分けは `references/short-body.md` にある。

### 点検レポートは同じ構成にする

`docs-sync`・`pr-review`・`harness-audit`・`code-audit` のレポートは、同じ見出しの構成にする。4 つを同じ順で読めるようにするため。正典は `references/report-format.md`。ワークフローはファイルを読めないため、プロンプトに写しを持つ。決まりを変えるときは、次の箇所もそろえて直す。

- `references/report-format.md`
- `skills/docs-sync/output-template.md`
- `workflows/pr-review.js` の Report の段
- `workflows/harness-audit-run.js` の Report の段
- `workflows/code-audit-run.js` の Report の段
- `scripts/audit-report.js`（2 つの監査のレポートを組み立てる）

### 出力先のパスは、前後を区切って伝える

書き出したファイルのパスを伝えるときは、パスの前後を半角スペースか改行で区切る（例：「レポート： `tmp/<ブランチ名>/pr-review_<ts>.md`」）。全角の「：」などがパスに続くと、その文字までリンクに含まれ、Ctrl + クリックで開けないため。

ワークフローにはこの README を読ませにくい。そのため、各スキル・ワークフローにも同じ 1 文を書いている。規約を変えるときは、次の箇所もそろえて直す。

- `skills/` の `ai-report`・`code-audit`・`docs-sync`・`harness-audit`・`pr-create` の `SKILL.md`
- `skills/issue-pr-sync/result-format.md`・`skills/issue-start/result-template.md`
- `workflows/pr-review.js` の戻り値

### ハーネス監査は、設計思想を物差しにし、実行前に見込みを示す

`harness-audit` は、リポジトリがこのマーケットプレイスの設計思想に合うかを見る。範囲を全体にすると最終チェックになり、init-repo から作り直した後や、統合ブランチへのマージ前に使う。差分やパスに絞ると、PR の前に、ブランチで変えたファイルだけを安く見られる。

- 物差し：利用先には `docs/values`・`docs/policies` が配られないため、要点を `references/harness-principles.md` に同梱する（[P5](../../docs/policies/p05-standalone-plugin.md)）。価値・方針・init-repo の土台を変えたら、この要約も直す
- 仕組みの欠け：存在するファイルを読むだけでは、土台の欠けに気づけない。そのため、init-repo の印があるリポジトリでは、要約の「土台の仕組み」を役割ごとに確かめる
- 範囲：全体・差分・パス（ディレクトリかファイル）から選ぶ。差分は `docs-sync` と同じく、マージ先と比べる（`references/base-branch.md`）。絞っても、規約のずれと仕組みの欠けは全体を見る。この 2 つは対象の一覧に依らず、リポジトリの規約から調べるため。範囲の外との値の矛盾・重複は見つからないため、レポートの注記に「範囲」と「見ていないもの」を書く
- 見込みの確認：Workflow は利用者に質問できないため、入口をスキルにし、件数・総量・エージェント数を示して続けるかを聞く。その前に、範囲を決める前にも、トークンを非常に多く使うことと、容量のあるプランで使う前提であることを伝え、進めるかを聞く。件数と体数は、範囲を決めた後でないと出せないため。どちらの問いも、回答が無ければ進まない
- Workflow が使えないとき：入口のスキルが最初に確かめ、`/config` の「Dynamic workflows」を案内する。Pro では初期設定でオフのため
- 利用上限：一度の実行で 5 時間枠を使い切ることがあるため、見込みに使用率と実行に向く時期を添え、実行中は `scripts/rate-limit-watch.js` で 5 時間枠の使用率を見て、しきい値（既定 90%）で Workflow を止める（`references/audit-usage.md`）。使用率は、`config:setup-global` のステータスラインが書く `~/.claude/statusline/rate-limits.json` から読む。使用率はステータスラインの入力でしか取れないため。`config` が無いときは、監視なしで続ける（[P5](../../docs/policies/p05-standalone-plugin.md)）。7 日枠は止めず、人に判断を任せる。止めても数日待てないため。使う量の数値は、測っていないため示さない
- 自動の再開：しきい値で止めた後、リセットを待って続きから動かすかを、見込みの後に聞く。選ばれたときだけ、同じスクリプトの `--wait-reset` を background の Bash で動かし、リセットの後に `resumeFromRunId` で再開する。監視と同じ仕組みで、終わると Claude に通知が来るため。7 日枠の使用率がしきい値以上か、読めないときは再開しない。人がいない間に、週の上限を使い切らないため
- レポートの組み立て：確定した指摘を、レポートより先に `_findings.json` へ、25 件ずつの断片に分けて書き、`scripts/audit-report.js` でレポートにする。1 体に全件を渡して書かせると、指摘が多いとき（`code-audit` で 410 件・757 件）に、依頼が長すぎて失敗したため。レポートだけ書けなかったときも、JSON から組み立て直せる。スクリプトのパスは、ワークフローからは分からないため、スキルが `args` で渡す。`pr-review` は入口のスキルが無くパスを渡せず、非エンジニアにも分かる文に直す役目もあるため、25 件を超えたらエージェントが分けて書く。推奨アクションは、`harness-audit` では同じ原因をまとめる判断が要るため 1 体が決め、`code-audit` では原因の束から組む
- モデル：`workflows/harness-audit-run.js` の `MODELS` で段ごとに固定する。呼ぶ人のモデルで費用が変わらないようにするため。判断の段は opus にし、質を落とさない（[V1](../../docs/values/v01-quality-over-speed.md)）。数の多い検査は sonnet にし、誤検出は検証の段で落とす。使うモデルと effort は、見込み・開始時のログ・レポートの注記・最後の報告に出す。どの設定で見た結果かを、読み手が確かめられるようにするため
- 束ねる：エージェントは 1 体ごとに共通の前提を読むため、体数がそのまま費用になる。小さいファイルは束ねて 1 体で検査する（`BATCH`）
- 2 段の突合：1 体が読む事実が多すぎると取りこぼすため、件数が多いときは、ディレクトリの群ごとに突き合わせてから全体で突き合わせる（`DETECT_GROUP`）

### コード監査は、地図とケースを先に作り、静的に読んで検証する

`code-audit` は、システムそのもののバグ・考慮漏れ・仕様や構成との食い違いなど（`skills/code-audit/viewpoints.md` の観点）を見る。脆弱性は claude-security が、設計思想・規約への適合は `harness-audit` が見るため、扱わない。組み込みの `/code-review` は差分の正確性を見るもので、仕様と実装を突き合わせ、ケースを洗い出してから全体を調べる流れは持たない。

- 流れ：Map（入口・モジュール・データの流れ・状態・前提の地図）→ Cases（機能ごとのケース）→ Inspect（束ごとにケースを当てる）→ Verify（候補を 1 件ずつ敵対的に検証）→ Recheck（`--recheck` のときだけ。前回の指摘が直ったかを確かめる）→ Group（確定した指摘を原因の束にまとめる）→ Sweep（束ごとに同じ型の箇所を探し、見つけた箇所を検証する）→ Report の順に動く。ケースを先に作るのは、ファイルを読むだけでは、何を確かめるべきかが決まらないため
- 静的な読解が本体：Workflow はコードやテストを実行しない。実行には環境と副作用が伴い、許可の線引き（[P1](../../docs/policies/p01-operation-boundary.md)）が広がるため
- ブラウザでの確認：`--urls` を付けると、Workflow の後にスキルが Claude in Chrome でサーバーを開き、指摘を確かめてレポートに書き足す。手元（`localhost` など）では操作もするが、手元の外（ステージング・本番）では開いて読むだけにする。URL を複数渡すと、操作が要る確認は手元で、読むだけの確認と計測は手元の外で行う（`--diff` の監査は、手元があれば手元で行う）。画面が手元でも API が手元の外につながれば、手元の外として扱う。本番で送信・削除すると、共有・本番の DB に書き込み、P1 の禁止に当たるため。ログインは人が行い、Claude はブラウザの保存領域を読まない。ブラウザは 1 つしか無く、並行して動くエージェントでは操作がぶつかるため、Workflow には入れない
- 通信と画面の計測：`--urls` のとき、画面のルートを 3 回ずつ開き、通信・表示の速さ・表示のずれ・長いタスク・DOM の要素数・画像の大きさ・メモリ・コンソールを測る（`skills/code-audit/browser-metrics.md`）。基準は、要件の数値を先に使い（超えたら high）、無ければ web.dev と Lighthouse の公開している基準を使う（不良を超えたら medium）。1 台・1 回の実験室の値のため、一般的な基準では high にしない。通信の問題とコンソールのエラーは、コードで原因を確かめたものだけを指摘にする。Lighthouse の点数・Coverage・ヒープのスナップショット・負荷は、Claude in Chrome では測れないため、注記に書く。ログのファイルは受け取らない。ログには秘密や個人の情報が入りうるうえ、通信の記録で、要らない通信と遅い通信を探せるため
- 文書は検査しない：`.md` などの文書は、意図した振る舞いとして Map の段に渡す（`DOC_EXT`）。仕様と実装を突き合わせる根拠にするため
- 観点の正典：`skills/code-audit/viewpoints.md`。スキルが本文を `args.viewpoints` で渡し、ワークフローは写しを持たない
- `pr-review` との対応：`pr-review` が見る点のうち `code-audit` に無いものが出ないよう、`skills/code-audit/pr-review-coverage.md` に対応を置く。ブラウザごとの差は、Chrome を前提にするため扱わない
- 不要なコード：動的な呼び出し（文字列でのディスパッチ・リフレクション・規約による自動読み込み）で使われうるものは、確定にせず low の「要確認」にする。静的には言い切れないため
- 仕様や構成との食い違い：Map の段が `docs/specs/`（機能要件・非機能要件）と `docs/architecture/`（構成要素・依存の向き・リクエストの経路）を読み、実装と突き合わせる。そのため、先に `harness-audit` で文書の食い違いを直してから動かすと、誤った仕様を前提にせずに済む
- 一般的な考慮：文書に無い考慮（失敗の見え方・読み込みとメモリの効率・処理の置き場所の使い分けなど）も見る。ただし、使っている技術の公式の推奨か広く知られた慣行に基づき、具体的な場面（その操作・入力・データの量のとき何が起きるか）を示せるものだけにする。指摘には、根拠が仕様か一般的な考慮かを書く。リポジトリの決まりが別の作り方を決めていれば、そちらに従う（[P6](../../docs/policies/p06-common-template.md) の「同梱の決まりは既定」）
- コメントと実装の食い違い：コメントが書く挙動と、実装の挙動を比べる。処理の中身を読む段を持つのは `code-audit` のため。コメントと README などほかの文書の値の食い違いは、ファイルをまたぐ突合を持つ `harness-audit` の「値の矛盾」が見る
- 範囲・見込みの確認・利用上限の監視・自動の再開・レポートの組み立て・モデルの固定・束ね方は、`harness-audit` と同じ考え方にする。範囲の決め方は `references/audit-scope.md` を 2 つのスキルで共有する
- 検証の枠：検証は候補ごとに 1 体のため、エージェント数の上限から枠が決まる。確定した指摘を `_findings.json` に書く体数は、先に取り分ける。枠は束ごとに均等に配り、束の中は重大度の高い候補から使う。先に終わった束の候補だけで枠を使い切らないようにするため。使われなかった分は、残りの候補へ重大度の順に配る
- 範囲を分ける：見込みの候補（束の数 × 4）が検証の枠を超えうるときは、上位のディレクトリごとに分けて実行できる。超えた分は、後から `--verify` を打つまで検証されないため。差分を分けたときは、レポートの範囲に、見たディレクトリを書く
- 原因の束と同じ型の探索：確定した指摘を原因ごとにまとめて `_groups.md` に書き、推奨アクションを束で組む。束ごとに、同じ型の箇所をリポジトリ全体から探して検証する。直した箇所の外に、同じ型の箇所が残りやすいため。探す束は重いものから 20 個、検証は束ごとに 5 件までで、その体数は検証の枠から先に取り分ける。超えた分は `_unverified.json` に残す。`--verify` では、渡した候補だけを検証するため、探さない
- 前回の指摘の再点検：`--diff --recheck <レポート>` は、前回の確定指摘が今のコードで直っているかを確かめる。直っていない指摘と確かめられなかった指摘は、今回の指摘に含める。同じファイルの 5 行以内に同じ観点の指摘があれば、足さずに、重い方の重大度にして前回の番号と問題を添える。ブラウザで見つけた B 番号の指摘も読み、コードの読解で判断できないものは「確かめられない」にする。文書の修正やファイルの削除だけで直したときのために、差分に検査するコードが無くても確かめる。直った指摘も原因の束に入れて、同じ型の箇所を全体から探す。直した箇所の外に、同じ型の箇所が残りやすいため。`--diff` と一緒にだけ使う。差分でなければ、何を直したかが分からないため。`args` にはレポートのパスだけを渡す（`--verify` と同じ理由）
- 再現テストの雛形：Map の段がテストの方針の文書を読み、あれば、検証の段が確定した指摘に雛形を付ける。テストのファイルは作らず、実行もしない。方針の文書が無ければ付けない。合わせる書き方が決まらないため。変えた分岐にテストがあるかは見ない。全体の監査では対象が多すぎるため
- 再開：戻り値の前に止まった実行は、`resumeFromRunId` で再開する（`skills/code-audit/errors.md`）。最初からやり直すと、終わった分の利用上限をもう一度使うため。呼ぶ順が前の実行と変わった所から後は、動かし直す
- 検証しなかった候補：枠を超えた候補と、検証の段が止まった候補は `_unverified.json` に残し、`--verify` で後から検証する。件数だけを書くと、検査し直さないと中身が分からないため。`--verify` には JSON のパスだけを渡し、中身はエージェントが読む。呼び出し元が `args` に書き写すと、件数が多いときに渡せないため。JSON を書く体数はエージェント数の残りで抑え、残せない分は重大度の低いものから外して件数を伝える。上限に当たると、レポートも書けなくなるため。枠の超過を小さい範囲で確かめるときは、Workflow の `args` の `testVerifyBudget` で枠を小さくする（スキルの引数には出さない）
