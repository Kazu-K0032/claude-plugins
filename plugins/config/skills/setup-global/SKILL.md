---
name: setup-global
description: ユーザー全体の Claude Code 設定（~/.claude/settings.json・~/.claude/CLAUDE.md）に、Powerline 風の 2 行ステータスライン（モデルと推論の強さ・コンテキスト使用率のバー・ブランチ・累計トークン・コスト・経過時間・利用上限の消費率）と日本語での応答を設定し、Claude in Chrome で呼び出し側の PC のブラウザを使う決まりを入れる。新しい PC で Claude Code を使い始める時、またはステータスラインのスクリプトを更新したい時に使用する
disable-model-invocation: true
allowed-tools: Read, Bash(node --version:*), Bash(diff:*)
argument-hint: "[--statusline-only | --language-only | --instructions-only（任意。省略時は statusline・language・instructions の 3 つ。付けるとその 1 つだけ）]"
---

# グローバル設定の導入（setup-global）

ユーザースコープの設定ファイル `~/.claude/settings.json` に、2 行のステータスラインと日本語での応答を入れる。`~/.claude/CLAUDE.md` には、Claude in Chrome のブラウザの選び方の決まり（`instructions`）を入れる。ステータスラインのスクリプトは、同梱版を `~/.claude/statusline/` にコピーして使う。

- 外へ書き込むもの：`~/.claude/settings.json` の `statusLine`・`language` と、`~/.claude/statusline/statusline.js`（置き換え前の版は `.bak` に移す）と、`~/.claude/CLAUDE.md` の印で囲んだ節。**既存の値は承認なしに上書きしない**
- 人がすること：変更計画の承認

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-global/scripts/statusline.js` | ステータスラインの本体。手順 1 で差分を取るとき、手順 4 でコピーするとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-global/statusline-display.md` | 手順 3 で今のステータスラインと同梱版の違いを示すとき、表示について聞かれたとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-global/verify.md` | 手順 5 で動作を確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-global/statusline-install.md` | 手順 4 で、スクリプトの配置・`settings.json` の新規作成をするとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-global/instructions.md` | `instructions` が対象のとき、手順 1〜5 で CLAUDE.md を扱うとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-global/browser-rule.md` | 手順 1・4 で、CLAUDE.md の節を比べる・足すとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-global/output-format.md` | 手順 2 で、すべて「同一」と報告するとき |

## 想定している引数

| 引数 | 対象 |
| --- | --- |
| 省略 | `statusLine`・`language`・`instructions` の 3 つ |
| `--statusline-only`（「statusline だけ」などの言い方も同じ） | `statusLine` のみ |
| `--language-only`（「language だけ」「日本語化だけ」などの言い方も同じ） | `language` のみ |
| `--instructions-only`（「CLAUDE.md だけ」などの言い方も同じ） | `instructions` のみ |

表に無い指定は使わず、使える指定を示して聞く。

## 出力先

次を入れる。

| 設定 | 値 | 効果 |
| --- | --- | --- |
| `statusLine` | `{"type": "command", "command": "node ~/.claude/statusline/statusline.js"}` | 画面下部に 2 行のステータスラインを出す |
| `language` | `"japanese"` | Claude の応答言語を日本語にする |
| `instructions`（`~/.claude/CLAUDE.md`） | 印で囲んだ節（`browser-rule.md`） | 呼び出し側の PC のブラウザを使わせる |

## 手順

### 1. 現状を確認する

1. `node --version` を実行し、Node.js が使えることを確認する。無い場合はステータスラインを導入せず、Node.js のインストールを案内する（`language`・`instructions` は導入できる）
1. `~/.claude/settings.json` を Read する。無い場合は新規作成になる。`instructions` が対象なら、`~/.claude/CLAUDE.md` も Read する（`instructions.md`）
1. `~/.claude/statusline/statusline.js` が既にあれば、同梱版との差分を取る

    ```bash
    diff -u ~/.claude/statusline/statusline.js "${CLAUDE_PLUGIN_ROOT}/skills/setup-global/scripts/statusline.js"
    ```

1. `statusLine.command` が自作のスクリプト（`~/.claude/statusline/statusline.js` 以外のファイル）を指していれば、そのスクリプトを Read する

### 2. 項目ごとに状態を判定する

引数で対象になった項目それぞれを、次の 3 状態に分ける。

| 項目 | 同一 | 未設定 | 異なる |
| --- | --- | --- | --- |
| `statusLine` | `type` が `command` で、`command` が `~/.claude/statusline/statusline.js` を `node` で実行している（`~` を展開した絶対パスやクォートの有無は同一とみなす。`padding` 等の他のキーは問わない） | キーが無い | 上記以外（自作スクリプト・別のコマンド） |
| `language` | `"japanese"`（大文字小文字は問わない） | キーが無い | 別の言語 |
| `statusline.js`（`statusLine` が対象のときのみ） | 同梱版と差分なし | ファイルが無い | 差分あり |
| `instructions`（`~/.claude/CLAUDE.md`） | 印の中身が同梱の文面と同じ | ファイルか印が無い | 印の中身が違う（印が壊れていれば書かない） |

対象の項目がすべて「同一」なら、現状だけを報告して**終了する**。承認を求めず、書き込み・コピー・動作確認もしない。報告の形は `output-format.md` に従う。

### 3. 変更計画を提示して承認を得る（必須）

「同一」以外の項目について、現状と選択肢を示す。「同一」の項目は「変更なし」と表に載せるだけにして、選択肢を出さない。同梱版との違いは、`statusline-display.md` の表示内容と比べて示す。

| 状態 | 示す内容 | 選択肢 |
| --- | --- | --- |
| 未設定 | 設定後の値 | 設定する / 設定しない |
| `statusLine` が異なる（自作スクリプト） | 今のスクリプトが表示している項目の要約と、同梱版との違い（同梱版に無い項目・同梱版にしか無い項目） | 置き換え / 据え置き / 今の表示項目を同梱版に足す（下記） |
| `statusLine` が異なる（スクリプト以外のコマンド） | 今の `command` の値と、それが表示するもの | 置き換え / 据え置き |
| `language` が異なる | 今の値 | `"japanese"` に置き換え / 据え置き |
| `statusline.js` が異なる | 差分の要点（どの表示が増える・減る・変わるか）。手で書き換えた形跡があれば明示する | 同梱版に更新 / 据え置き |
| `instructions` が未設定・異なる | `instructions.md` の「計画に出す」 | 設定する・置き換え / 設定しない・据え置き |

- 置き換えを選んだ場合、元の値は最後の報告に載せ、戻せるようにする。自作スクリプトのファイル自体は消さない
- 「今の表示項目を同梱版に足す」を選んだ場合は、`statusline-display.md` の「今の表示項目を同梱版に足すとき」に従う
- `.claude/settings.json`（プロジェクト）や `.claude/settings.local.json` に同じキーがあると、そちらが優先されてユーザー設定は効かない。カレントディレクトリにそれらがあれば Read して、上書きされる場合は伝える

### 4. 設定する

承認を得た項目だけを実行する。「同一」と「据え置き」の項目には触らない。

1. スクリプトを配置する（`statusLine` を設定・置き換え・更新する場合のみ）。`statusline-install.md` の「スクリプトを配置する」に従う（既存の版は `.bak` に残す）
1. `~/.claude/settings.json` に `statusLine` / `language` のキーを追加または置換する
    - 既存ファイルがある場合は Edit で該当キーだけを変える。他のキー・並び順・インデントは触らない。`statusLine` 内の `padding` 等の既存キーも残す
    - 無い場合は、`statusline-install.md` の「`settings.json` を新規作成する」の内容で作成する（設定しない項目のキーは除く）
1. `instructions` を設定・置き換える場合は、`instructions.md` の「書き込む」に従う

### 5. 動作を確認して報告する

`statusline.js` を配置・編集した場合だけ、`verify.md` のサンプル入力を流して、エラーなく 2 行が出ることを確かめる。最後に次を報告する。

- 項目ごとの結果（設定した / 置き換えた / 更新した / 据え置いた / 変更なし）と、置き換えた項目の元の値
- ステータスラインは次の描画（次のメッセージ送信など）から反映される。`language` と `instructions` は新しいセッションから効く
- プラグインの更新後は、再実行すると差分を確認して更新できる

## 禁止事項

- 承認なしに既存の `statusLine` / `language` / `statusline.js` / CLAUDE.md の印の中身を上書きしない
- すべて「同一」のときに、承認を求めたり書き込み・コピーをしたりしない
- ユーザーの自作スクリプトを削除・編集しない（同梱版への取り込みは `~/.claude/statusline/statusline.js` 側で行う）
- `~/.claude/settings.json` の他のキーを変更・整形しない。`~/.claude/CLAUDE.md` は、印の外を変更・整形しない
- プロジェクトの `.claude/settings.json` には書き込まない（このスキルはユーザースコープ専用）

$ARGUMENTS
