# config

ユーザー全体（`~/.claude/`）の Claude Code 設定を整える Skill 集。どのリポジトリで作業していても共通の設定（ステータスライン・応答言語・Claude in Chrome のブラウザの選び方の決まり）を入れること、作業の完了や入力待ちを通知するフックを入れること、Claude がデスクトップのアプリを操作する準備（agent-desktop の導入・アプリを閉じる操作のガード・操作の決まり）をすること、このマーケットプレイスのプラグインで見つけた不具合・改善案を Issue にすること、サイドバーのボタンで応答の書き方とチャットモードを切り替え、スキルの実行時に `SKILL.md` へのリンクを出す mod を入れることを扱う。

リポジトリ単位の設定（`.claude/`・`.github/` 等）は [project](../project/README.md) の `/project:init-repo` が扱う。例外として、`/config:plugin-feedback` だけは、承認を省く切り替えを作業ディレクトリの `.claude/settings.local.json` に書き込む（理由は「設計上の決めごと」）。

## 収録スキル

| スキル | 用途 |
| --- | --- |
| `/config:setup-global` | `~/.claude/settings.json` に 2 行のステータスラインと日本語での応答（`language`）を設定。ステータスラインは、利用上限の値を `~/.claude/statusline/rate-limits.json` にも書き出す（`aidd` の監査が使用率を見るため）。`~/.claude/CLAUDE.md` に、Claude in Chrome で複数のブラウザがつながっているとき呼び出し側の PC のブラウザを使う決まり（`instructions`）を、印で囲んだ節として足す。`--instructions-only` で、この決まりだけを扱える |
| `/config:setup-notify` | 応答の完了・API エラーでの中断・入力待ちを PC の通知で知らせるフックを、`~/.claude/settings.json` に足す。送り先を設定すれば、[ntfy](https://ntfy.sh/) でスマホにも届く。`--off`・`--on` で一時停止と再開（`--done-only` などで 1 種類に絞れる）、`--uninstall` で取り外し |
| `/config:setup-desktop` | Claude がアプリを操作する準備をする。[agent-desktop](https://github.com/vercel-labs/agent-desktop) の導入（MCP への登録は任意）、アプリを閉じる操作（終了・Alt+F4・Cmd+Q）を実行前の確認にして座標のマウス操作を拒否するガード、リポジトリの専用の手段を優先する決まり（`~/.claude/CLAUDE.md`）を入れる。`--uninstall` でガードと決まりを取り外し。止まらない操作は [install.md](skills/setup-desktop/install.md#止まるもの止まらないもの) |
| `/config:plugin-feedback` | セッション中に見つけた、このマーケットプレイスのプラグインの不具合・改善案を、下書きの承認後に `Kazu-K0032/claude-plugins` の Issue にする（関連する Issue があればコメントで追記。承認は省くこともできる）。下書きの前に、同じ件の Issue の状況と、方針とのずれを伝える |
| `/config:mod-output-customize` | サイドバーのボタンで、応答の書き方・読み取り専用のチャットモードを切り替える mod を `~/.claude/mods/` に入れる。この mod は、`aidd`・`config`・`project` のスキルの実行時に、その `SKILL.md` へのリンクも出す。詳細は [README](skills/mod-output-customize/README.md) |

`/config:plugin-feedback` は、標準の `/feedback` とは送り先が違う。`/feedback` は Claude Code 本体の不具合を Anthropic へ送る。`/config:plugin-feedback` は、このマーケットプレイスのプラグイン（`aidd`・`config`・`project`）の不具合・改善案をこのリポジトリの Issue にする。

## 起票の提案

config を入れると、セッションの開始時にフック（`hooks/hooks.json`）が短い文面を Claude の文脈に入れる。これにより、プラグインの不具合や改善案が分かったとき、Claude が作業の区切りで「Issue にしますか？」と 1 行で尋ねるようになる。Claude が気づいたときだけでなく、ユーザーがプラグインへの要望（「〜してほしい」など）を述べたときも尋ねる。スキルの結果にユーザーが違和感を示したとき（「何か違くない？」など）も、原因がスキル側にあるか、同じずれが繰り返していれば尋ねる。起票するのは、同意して `/config:plugin-feedback` の下書きを承認したときだけ（承認を省く方法は後述）。`/config:plugin-feedback` を直接呼んだときは、起票するかは尋ねず、下書きの承認だけを取る。

config を入れて最初のセッションだけ、報告の窓口（`/config:plugin-feedback` とこのリポジトリへのリンク）をユーザーにも画面で知らせる。表示済みの印は、プラグインのデータ用フォルダ（`~/.claude/plugins/data/` 配下。プラグインの更新後も残り、アンインストールで消える）に置く。

提案が要らない場合は、環境変数 `CLAUDE_PLUGIN_FEEDBACK=off` を設定する（`~/.claude/settings.json` の `env` に入れればよい）。フックは Node.js で動く。Node.js が無い環境では何もせずに終わり、提案が出ないだけになる。

下書きの承認を省くかは、環境変数 `CLAUDE_PLUGIN_FEEDBACK_SKIP_APPROVAL` で切り替える。`true` か `on`（大文字・小文字は問わない）なら承認を省いてそのまま起票し、それ以外（`off`・未設定など）なら承認を取る。

- `/config:plugin-feedback` を初めて実行したとき、作業ディレクトリの `.claude/settings.local.json` の `env` に `off` を書き込む。ほかの場所（`~/.claude/settings.json` など）で既に設定していれば書き込まない
- 実行のたびに、今の値と設定場所、変え方（「承認が要らなければ `true` に変えてください」など）を伝える
- どのプロジェクトでも省くなら、`~/.claude/settings.json` の `env` に `true` を入れる。ただし、そのプロジェクトの `settings.local.json` に書き込み済みの `off` があれば、そちらが優先される
- 書き込みを断ると、次の実行でもまた書き込もうとする。止めるには、`~/.claude/settings.json` の `env` にこの変数を入れる（`off` でもよい）
- その回だけ省くなら、会話で「そのまま起票して」と伝える
- auto memory やプロジェクトの CLAUDE.md の指示でも省けるが、効くのはそのプロジェクトだけ。どのプロジェクトでも省くなら、上の `~/.claude/settings.json` を使う
- 省いたときは、省いた理由と、公開前に言い換えた箇所を起票後に報告する

作者（Kazu-K0032）以外が起票する場合の違いは次のとおり。

- 起票した Issue にラベルは付かない。書き込み権限が無いと、GitHub が指定したラベルを黙って捨てるため。ラベルは作者が付ける
- `gh` が無い・ログインしていない・fine-grained トークンで書き込めない場合は、下書きを作り、Web の起票画面に貼り付けてもらう

## 導入

ユーザー全体の設定を扱うため、**user スコープ**でインストールする。

```bash
/plugin install config@kazu
```

## ディレクトリ構成

```text
config/
├── .claude-plugin/
│   └── plugin.json          # プラグインのマニフェスト
├── hooks/
│   ├── hooks.json           # SessionStart で plugin-feedback.js を実行する（Node.js が無ければ何もしない）
│   ├── plugin-feedback.js   # 起票の提案の文面と、初回だけのお知らせを出す（CLAUDE_PLUGIN_FEEDBACK=off なら出さない）
│   └── plugin-feedback.md   # 起票の提案の文面
├── references/
│   └── ask-no-answer.md     # AskUserQuestion に回答が無いまま返ったときの進み方（aidd と同じ内容のコピー）
└── skills/
    ├── setup-global/
    │   ├── SKILL.md
    │   ├── browser-rule.md        # CLAUDE.md に足す、ブラウザの選び方の決まりの文面
    │   ├── instructions.md        # CLAUDE.md の判定・計画・書き込み・確認
    │   ├── output-format.md       # すべて「同一」のときの報告の形
    │   ├── statusline-display.md  # ステータスラインの表示内容
    │   ├── statusline-install.md  # statusLine の判定・スクリプトの配置と settings.json の新規作成
    │   ├── verify.md              # 導入後の動作の確かめ方
    │   └── scripts/
    │       └── statusline.js  # ステータスラインの本体（~/.claude/statusline/ へコピーして使う。同じフォルダに rate-limits.json を書く）
    ├── setup-notify/
    │   ├── SKILL.md
    │   ├── install.md         # リポジトリ側の通知のフックの確認・スクリプトの配置・フックの追加・動作の確かめ方
    │   ├── control.md         # 通知の一時停止と再開
    │   ├── uninstall.md       # フックの取り外し
    │   ├── phone.md           # スマホでの受け取り方
    │   └── scripts/
    │       └── notify.js      # 通知の本体（~/.claude/notify/ へコピーして使う）
    ├── setup-desktop/
    │   ├── SKILL.md
    │   ├── install.md         # ガード（権限ルールとフック）と操作の決まりの追加・止まる範囲
    │   ├── agent-desktop.md   # agent-desktop の導入と MCP の登録
    │   ├── app-rule.md        # CLAUDE.md に足す、アプリの操作の決まりの文面
    │   ├── uninstall.md       # ガードと操作の決まりの取り外し
    │   └── scripts/
    │       └── guard-desktop.js  # アプリを閉じる操作を確認に回すフック（~/.claude/desktop-guard/ へコピーして使う）
    ├── plugin-feedback/
    │   ├── SKILL.md
    │   ├── references/
    │   │   ├── approval.md         # 下書きの承認を取るか・省くか
    │   │   ├── existing-issues.md  # 既存の Issue の探し方と扱い
    │   │   ├── gh-access.md        # gh の前提・権限と、書き込めないとき
    │   │   ├── issue-format.md     # Issue・コメントの本文の型と、公開前の点検項目
    │   │   ├── policy-check.md     # 方針と照らす
    │   │   ├── short-body.md       # 本文の書き方と概要の上限・数え方（aidd と同じ写し）
    │   │   └── triage.md           # 起票する件の切り分け
    │   └── scripts/
    │       └── body_length.js   # 本文の文字数を数える（aidd と同じ写し）
    └── mod-output-customize/
        ├── SKILL.md
        ├── README.md            # 使い方と収録物
        ├── errors.md            # 入れる・確かめるときに失敗した場合
        ├── features.md          # mod の機能
        ├── uninstall.md         # mod を外す
        └── files/
            └── mod-output-customize/  # mod の本体（~/.claude/mods/ へコピーして使う）
```

## 設計上の決めごと

- **スクリプトは Node.js で書き、外部パッケージを使わない**。ステータスラインは描画のたびに実行されるため、`jq` のような追加ツールに頼らず、Windows・macOS・Linux で同じように動くようにする。mod だけは例外で、Claude Code 自身の環境（Node.js も DOM も無い）で動く TypeScript で書く
- **mod は config から直接読み込まず、スキルでコピーして入れる**。config を入れた全員に、既定で ON の指示がプロンプトのたびに足されるのを避け、使いたい人だけが入れられるようにする。読み込みは `~/.claude/settings.json` の `env.CLAUDE_CODE_PLUGIN_DIRS` で行い、プラグインの更新後は `/config:mod-output-customize` を再実行してコピーし直す（ステータスラインと同じ）
- **スキルの手順書へのリンクは、mod で出す**。フックの `systemMessage` はリンクの書式を受け付けず、長い URL がそのまま出るため、mod の `ui.render` でテキストリンクとして描く。リンク先は、入れているプラグインの版のタグ（`~/.claude/plugins/installed_plugins.json` の版から作る）。版が `数字.数字.数字` の形でなければ入れたコミット（`gitCommitSha`）、それも使えなければ `main` を指す。タグはリリースで作られるため、版を上げてもリリース前は開けない。同じプラグインの記録が複数あって動いている版を選べないとき、手元に `SKILL.md` が無い workflow（`pr-review` など）は、リンクを出さない。止めるボタンは付けない（要らなければ mod を外す）
- **ステータスラインのスクリプトは `~/.claude/` へコピーして使う**。プラグインは `statusLine` を設定できず、ユーザーの `settings.json` では `${CLAUDE_PLUGIN_ROOT}` が展開されないため。プラグインの更新後は `/config:setup-global` を再実行してコピーし直す
- **ステータスラインは、利用上限の値を `rate-limits.json` に書き出す**。使用率は Claude Code がステータスラインに渡す `rate_limits` でしか取れず、`aidd` の `harness-audit`・`code-audit` が、実行中の 5 時間枠の使用率と、止めた後に自動で再開してよいか（リセットの時刻と 7 日枠の使用率）を見るため。書き出し先は `statusline.js` と同じフォルダ（`~/.claude/statusline/`）。別のセッションの古い値で戻さないよう、枠ごとにリセット時刻が新しいほう（同じなら使用率が大きいほう）を残し、一時ファイルに書いて改名する。メイン会話が待っている間も書き直すよう、`statusLine` に `refreshInterval: 60` を入れる。監視は 3 分以上前の値を古いとみなすため、3 分未満にする。形は `aidd` の `references/audit-usage.md` と同じ内容で書き、片方を直したらもう片方も直す
- **通知は `setup-notify` で入れた人にだけ出す**。config の `hooks/hooks.json` に通知のフックを置くと、config を入れた全員に、応答のたびに通知が出るため。スクリプトは、ステータスラインと同じく `~/.claude/` へコピーして使う
  - 完了の通知には Stop フックを使う。起票の提案（下）で Stop を採らないのは、毎ターン作業に割り込むため。通知のフックは標準出力に何も書かず、Claude の作業の流れを変えない
  - 毎回の通知が要らない人のために、種類ごとに止められる（`--off --done-only` など）。フックを残したままファイル 1 つで切り替えるため、次の通知から効く
  - `setup-global` に含めない。通知は要る人と要らない人が分かれ、`setup-global` の本文が長さの上限（[P9](../../docs/policies/p09-readable-ai-docs.md)）の近くにあるため
  - スマホへ送るのは決まった文だけで、会話の内容やフォルダ名は送らない。送り先の URL は、知る人なら誰でも読み書きできるため、利用者が自分で書き、スキルは読まない
- **デスクトップ操作のセットアップは、ユーザー全体の設定に入れる**。agent-desktop は、どのリポジトリで作業していても同じ PC のアプリに届き、VS Code が閉じるとセッションごと止まるため。agent-desktop が無い PC に入れても、当たる操作が無く、何も起きない
  - 権限ルール（ask・deny）で書けるものはルールにし、ルールで当たらないもの（引数の中身で決まる終了のキーと一括実行の中身、`agent-desktop.exe`・`npx`・パス指定で呼ぶ形）はフックで見る。ルールは MCP のツールの引数を見られず、決まった書き出しのコマンドにしか当たらないため
  - 座標のマウス操作は、確認ではなく拒否にする。座標だけの入力は、前面にある別のアプリに届き、確認の画面を見ても届く先が分からないため
  - `setup-global` に含めない。agent-desktop を使わない人には要らず、座標でしか押せない画面を操作できなくなるため
  - 本体の導入と MCP の登録は、ガードを入れた後にする。操作できるのに止まらない時間を作らないため
  - アプリの操作は、リポジトリの専用の手段（`CLAUDE.md` の決まり・MCP・スキルなど）を優先し、無いときに agent-desktop を使う決まりにする。専用の手段には、そのアプリに合わせた手順と注意が入っているため。決まりは、`setup-global` と同じく、印で囲んだ節として足す
- **既存の設定は承認なしに上書きしない**（[P1](../../docs/policies/p01-operation-boundary.md)）。`setup-global` は変更前後の値を表で見せてから書き込む
- **`~/.claude/CLAUDE.md` には、印で囲んだ節だけを足す**。CLAUDE.md は利用者が自由に書く文書で、設定のキーのように値を比べられない。そのため、開始・終了の印の間だけを同梱の文面（`setup-global` は `browser-rule.md`、`setup-desktop` は `app-rule.md`）と比べ、印の外には触れない。利用者が手で書いた指示を消さず、再実行で「同一・未設定・異なる」を判定できるようにするため。印が壊れているときは書かない
- **起票の提案は SessionStart フックで入れる**。SessionStart の出力はそのまま Claude の文脈に入り、プラグインと一緒に更新・削除される。ほかの方法は次の理由で採らない
  - SessionEnd フック：出力が Claude にもユーザーにも届かない
  - Stop フック：毎ターン発火し、作業に割り込む
  - `~/.claude/rules/` にルールを置く：保護されたパスのため書き込むたびに承認が要る。プラグインを更新しても中身が古いまま残る
- **GitHub へ書き込む前に、下書きの承認を取る**。`plugin-feedback` は下書きの全文を見せて承認を取る。`gh issue create` / `gh issue comment` は `allowed-tools` に載せず、通常の許可プロンプトも通す
  - 承認を省くのは、ユーザーが省くよう求めたとき（`CLAUDE_PLUGIN_FEEDBACK_SKIP_APPROVAL` が `true`・`on` か、会話・CLAUDE.md・記憶での指示）だけ。省いたら、理由を起票後の報告に書く。結果だけを見たユーザーにも、確認が無かった理由が分かるようにするため
  - スキルを直接呼んだことは、起票への同意とはみなすが、下書きの承認とはみなさない。公開リポジトリに載る本文（公開前に言い換えた後のもの）を、ユーザーはまだ見ていないため
  - 承認を省く切り替えは、提案を止める `CLAUDE_PLUGIN_FEEDBACK` とは別の変数にする。同じ変数に値を足すと、「提案は止める」と「承認は省く」を同時に指定できないため
  - 初めての実行で `settings.local.json` に既定値（`off`）を書き込み、実行のたびに今の値と変え方を伝える。切り替えがあることに、README を読まなくても気づけるようにするため。書き込むときは通常の許可プロンプトを通し、ほかのキーは変えない
  - この書き込みは、[P1](../../docs/policies/p01-operation-boundary.md)（`settings.local.json` への書き込みの条件）に沿う。切り替えをプロジェクトごとの見える場所に置き、その場で変えられるようにするため
  - ほかの場所で既に設定していれば、`settings.local.json` には書き込まない。`settings.local.json` はユーザー全体の設定より優先されるため、書き込むと `~/.claude/settings.json` の設定を上書きしてしまう
  - 値は、環境変数より先に `settings.local.json` から読む。環境変数はセッションの開始時に決まるため、途中でファイルを書き換えた値を拾えない
- **下書きの前に、同じ件の Issue の状況と方針とのずれを伝える**。作者が Issue を読んでから、対応待ちの件・対応しないと決めた件・方針とずれる件だと気づく手間を省くため
  - 方針（`docs/values/`・`docs/policies/`）は、`gh api` で GitHub から読む。`docs/` はプラグインと一緒に配られないため（[P5](../../docs/policies/p05-standalone-plugin.md) の例外）。`gh api` は書き込みもできるため、`allowed-tools` には入れない
  - ずれの判断は Claude の判断のため、起票は止めない。ずれを伝え、承知で求める理由をユーザーに書いてもらう。承認を省く設定でも、この問いは省かない
- **起票先は `--repo Kazu-K0032/claude-plugins` に固定する**。既存の Issue の本文・ラベルは変えない。公開リポジトリのため、利用先のリポジトリ名・トークン・業務のファイルの中身は下書きから消す
