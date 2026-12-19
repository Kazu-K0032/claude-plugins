---
name: setup-notify
description: 応答の完了・API エラーでの中断・入力待ちを、PC の通知（任意で ntfy によるスマホへの通知）で知らせるフックを、ユーザー全体の ~/.claude/settings.json に入れる。--off と --on で一時停止と再開、--uninstall で取り外しができる。画面を見ていなくても作業の区切りを知りたい時に使用する
disable-model-invocation: true
allowed-tools: Read, Bash(node --version:*), Bash(diff:*)
argument-hint: "[--off | --on | --uninstall（任意。省略時は導入・更新する。付けると通知の一時停止・再開・取り外しをする）] [--done-only | --error-only | --input-only（任意。省略時は 3 種類すべて。--off・--on の対象を 1 種類に絞る）]"
---

# 通知フックの導入（setup-notify）

応答の完了・API エラーでの中断・入力待ちを通知するフックを、`~/.claude/settings.json` に入れる。通知のスクリプトは、同梱版を `~/.claude/notify/` にコピーして使う。通知先は人ごとに違うため、ユーザー全体の設定にする。

- 外へ書き込むもの：`~/.claude/notify/` の `notify.js`（置き換え前の版は `.bak` に残す）と `config.json`、`~/.claude/settings.json` の `hooks` のうち通知の項目。**既存の値は承認なしに上書きしない**（`--off`・`--on` は、引数の指定を `config.json` を書き換える承認とする）
- 人がすること：変更計画の承認。スマホで受け取る場合の送り先の設定。取り外しのときのフォルダの削除

## 参照ファイル

| ファイル | いつ読むか |
| --- | --- |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-notify/scripts/notify.js` | 通知の本体。手順 1 で差分を取るとき、手順 4 でコピーするとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-notify/install.md` | 手順 1 でリポジトリ側の通知のフックを調べるとき、手順 2 で判定するとき、手順 4 で配置・フックの追加をするとき、手順 5 で確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-notify/phone.md` | スマホでの受け取り方を案内するとき、通知が届かないと言われたとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-notify/control.md` | 引数に `--off` か `--on` があるとき、手順 1 で一時停止中かを確かめるとき |
| `${CLAUDE_PLUGIN_ROOT}/skills/setup-notify/uninstall.md` | 引数に `--uninstall` があるとき |

## 想定している引数

| 引数 | 動き |
| --- | --- |
| 省略 | 導入・更新する（下の「手順」） |
| `--off` | 通知を一時停止する（`control.md`） |
| `--on` | 一時停止した通知を再開する（`control.md`） |
| `--uninstall` | フックを取り外す（`uninstall.md`） |
| `--done-only`・`--error-only`・`--input-only` | `--off`・`--on` の対象を、完了・中断・入力待ちの 1 種類に絞る |

表に無い指定、`--off`・`--on`・`--uninstall` の複数指定、`--off`・`--on` の無い絞り込みは、使える指定を示して聞く。

## 出力先

| 置くもの | 内容 |
| --- | --- |
| `~/.claude/notify/notify.js` | 同梱版のコピー |
| `~/.claude/settings.json` の `hooks.Stop` | 応答の完了を通知する |
| 同 `hooks.StopFailure` | API エラーでの中断を通知する |
| 同 `hooks.Notification` | 許可や回答を待って止まっているときに通知する |

PC の通知は、Windows と WSL ではトースト、macOS では `osascript`、Linux では `notify-send` で出す。

## 手順

### 1. 現状を確認する

1. `node --version` を実行し、Node.js 18 以上が使えることを確かめる。使えなければ導入せず、Node.js のインストールを案内する
1. `~/.claude/settings.json` を Read する。無ければ新規作成になる
1. `~/.claude/notify/notify.js` が既にあれば、同梱版との差分を取る

    ```bash
    diff -u ~/.claude/notify/notify.js "${CLAUDE_PLUGIN_ROOT}/skills/setup-notify/scripts/notify.js"
    ```

1. `control.md` の「停止中かを確かめる」で、一時停止中の通知があるかを調べる。あれば、手順 2 で終了するときも手順 5 の報告でも、止まっている通知と `--on` で再開できることを伝える。入れ直しても停止は解けず、通知が出ない理由に気づけないため
1. `install.md` の「リポジトリ側の通知のフックを調べる」で、作業ディレクトリの `.claude/settings.json` と `.claude/settings.local.json` の `Stop`・`StopFailure`・`Notification` に通知のフックがあるかを調べる。ユーザー側にも入れると、同じ通知が 2 回出るため

### 2. 状態を判定する

`notify.js` と 3 つのフックを、それぞれ「同一・未設定・異なる」に分ける。基準は `install.md` の「判定」。

すべて「同一」なら、現状と `--off`・`--uninstall` が使えることを伝えて**終了する**。承認を求めず、書き込みも動作確認もしない。リポジトリ側に通知のフックがあれば、ファイルとイベントを 1 行で知らせる。すでに同じ通知が 2 回出ているため。

### 3. 変更計画を示して承認を得る（必須）

「同一」以外の項目について、現状と設定後の値を表で示し、設定するかを聞く。リポジトリ側に通知のフックがあれば、その表の前に `install.md` の形で示す。導入は止めない。あわせて次を伝える。

- 完了の通知は応答のたびに出る。要らなければ `--off --done-only` で止められる
- `notify.js` が手で書き換えられていれば、その差分。置き換え前の版は `.bak` に残る
- `settings.json` に `disableAllHooks: true` があると、通知は動かない

### 4. 設定する

承認を得た項目だけを、`install.md` の「スクリプトを配置する」「フックを足す」に従って設定する。ほかのフックとほかのキーは変えない。

### 5. 動作を確認して報告する

`install.md` の「動作を確かめる」を実行する。最後に次を報告する。

- 項目ごとの結果（設定した / 置き換えた / 据え置いた / 変更なし）
- 通知が実際に表示されたかは、利用者に見てもらう（Claude からは画面が見えない）
- 一時停止は `/config:setup-notify --off`、取り外しは `/config:setup-notify --uninstall`
- スマホでも受け取るなら、`phone.md` の手順を案内する
- プラグインの更新後は、再実行すると差分を確認して更新できる

## 禁止事項

- 承認なしに既存の `notify.js`・フックの項目を上書きしない
- `~/.claude/settings.json` の、通知以外のフックとキーを変更・整形しない
- `~/.claude/notify/ntfy-url` を Read しない。環境変数 `NTFY_TOPIC_URL` の値も表示しない。送り先は、知る人なら誰でも読み書きできるため
- 送り先を会話で聞いたり、代わりに書き込んだりしない
- ファイルやフォルダを削除しない
- プロジェクトの `.claude/settings.json`・`.claude/settings.local.json` には書き込まない。読むのは、手順 1 で `hooks` を調べるときと、`control.md` で止まっている環境変数の出どころを `env` の欄から探すときだけ。このスキルはユーザースコープ専用で、リポジトリ側のフックはチームで共有している場合があるため

$ARGUMENTS
