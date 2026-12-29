---
paths:
  - "plugins/aidd/references/markdown.md"
  - "plugins/project/references/markdown.md"
  - "plugins/aidd/references/ask-no-answer.md"
  - "plugins/config/references/ask-no-answer.md"
  - "plugins/project/references/ask-no-answer.md"
  - ".claude/rules/branch.md"
  - "plugins/project/skills/init-repo/files/.claude/rules/branch.md"
  - ".claude/rules/tmp-output.md"
  - "plugins/project/skills/init-repo/files/.claude/rules/tmp-output.md"
  - ".claude/rules/ai-docs.md"
  - "plugins/project/skills/init-repo/files/.claude/rules/ai-docs.md"
  - "plugins/aidd/references/short-body.md"
  - "plugins/config/skills/plugin-feedback/references/short-body.md"
  - "plugins/aidd/scripts/body_length.js"
  - "plugins/config/skills/plugin-feedback/scripts/body_length.js"
  - ".gitattributes"
  - "plugins/project/skills/init-repo/files/.gitattributes"
  - ".claude/hooks/guard-destructive.sh"
  - "plugins/project/skills/init-repo/files/.claude/hooks/guard-destructive.sh"
  - "plugins/project/skills/terraform/files/.claude/hooks/guard-terraform.sh"
  - "plugins/project/skills/gas/files/.claude/hooks/guard-clasp.sh"
  - ".claude/hooks/guard-claude-mention.sh"
  - ".github/workflows/label-pr-by-title.yml"
  - "plugins/project/skills/init-repo/files/.github/workflows/label-pr-by-title.yml"
  - ".github/workflows/plugin-checks.yml"
  - "plugins/project/skills/init-repo/files/.github/workflows/pr-checks.yml"
  - "plugins/config/skills/setup-global/scripts/statusline.js"
  - "plugins/aidd/references/audit-usage.md"
  - "plugins/aidd/scripts/rate-limit-watch.js"
  - "plugins/aidd/workflows/harness-audit-run.js"
  - "plugins/aidd/workflows/code-audit-run.js"
  - "plugins/aidd/workflows/pr-review.js"
  - "plugins/aidd/scripts/audit-report.js"
---

# 重複ファイルの同期ルール

プラグインはインストール時にそれぞれ単独でキャッシュへコピーされるため、別のプラグインのファイルを参照できない。そのため、同じ内容のファイルを複数のプラグインに置くことがある。このリポジトリ自身にも、テンプレートと同じ規約を置くことがある。片方だけ直して内容がずれるのを防ぐため、組になっているファイルをこの表で管理する。

## 同じ内容を持つファイルの組

| ファイル | 組になるファイル | 内容 | 意図的な差分 |
| --- | --- | --- | --- |
| `plugins/aidd/references/markdown.md` | `plugins/project/references/markdown.md` | markdownlint 準拠の書式 | なし |
| `plugins/aidd/references/ask-no-answer.md` | `plugins/config/references/ask-no-answer.md` | `AskUserQuestion` に回答が無いまま返ったときの進み方（[P13](../../docs/policies/p13-ask-only-for-judgment.md)） | なし |
| `plugins/aidd/references/ask-no-answer.md` | `plugins/project/references/ask-no-answer.md` | 同上（3 つのプラグインに同じ内容を置く） | なし |
| `plugins/aidd/references/short-body.md` | `plugins/config/skills/plugin-feedback/references/short-body.md` | Issue・PR の本文の書き方と長さ（[P8](../../docs/policies/p08-short-body.md)） | なし |
| `plugins/aidd/scripts/body_length.js` | `plugins/config/skills/plugin-feedback/scripts/body_length.js` | 本文の文字数を数えるスクリプト | なし |
| `.claude/rules/branch.md` | `plugins/project/skills/init-repo/files/.claude/rules/branch.md` | ブランチ名の規約 | なし |
| `.claude/rules/tmp-output.md` | `plugins/project/skills/init-repo/files/.claude/rules/tmp-output.md` | `tmp/` への出力の規約 | なし |
| `.claude/rules/ai-docs.md` | `plugins/project/skills/init-repo/files/.claude/rules/ai-docs.md` | AI が読む文書の書き方の規約（[P9](../../docs/policies/p09-readable-ai-docs.md)） | なし |
| `.gitattributes` | `plugins/project/skills/init-repo/files/.gitattributes` | `*.sh` を LF に固定する指定 | なし |
| `.claude/hooks/guard-destructive.sh` | `plugins/project/skills/init-repo/files/.claude/hooks/guard-destructive.sh` | 破壊的なコマンドを承認に回すフック | なし |
| `.github/workflows/label-pr-by-title.yml` | `plugins/project/skills/init-repo/files/.github/workflows/label-pr-by-title.yml` | PR のタイトルの【分類】から、分類のラベルを付け直すワークフロー | なし |

## 同じ値を書く箇所

ファイルの全体は違うが、同じ値を書いている箇所。片方だけ上げると、利用先とこのリポジトリで検査の結果がずれるため、そろえる。`check.py` は見ない。

- zizmor の版（`pipx run zizmor==<版>`）：`plugins/project/skills/init-repo/files/.github/workflows/pr-checks.yml` と `.github/workflows/plugin-checks.yml`。Dependabot は `run:` の版を上げないため、手で上げる
- `rate-limits.json` の形と書き方：`plugins/config/skills/setup-global/scripts/statusline.js`（書く側）と、`plugins/aidd/references/audit-usage.md`・`plugins/aidd/scripts/rate-limit-watch.js`（読む側）。プラグインをまたいでファイルでやり取りするため、片方だけ変えると監視が値を読めなくなる
- 小さいファイルの束ね方（`BATCH`）：`plugins/aidd/workflows/harness-audit-run.js` と `plugins/aidd/workflows/code-audit-run.js`。Workflow は自己完結で import できないため、同じ値を写して持つ。片方だけ変えると、2 つの監査で見込みの体数と費用の目安がずれる
- `_findings.json` の形：`plugins/aidd/workflows/code-audit-run.js`・`harness-audit-run.js`（書く側）と、`plugins/aidd/scripts/audit-report.js`（読む側）。片方だけ変えると、レポートを組み立てられない
- 観点・根拠・種別の識別子と日本語名：`code-audit-run.js` の `VIEWPOINTS`・`BASIS` と、`harness-audit-run.js` の `KIND_LEGEND`、`audit-report.js` の `VIEWPOINTS`・`BASIS`・`KINDS`（どれも上の項目のファイル）。片方だけ足すと、レポートに日本語名でなく英語の識別子が出る
- 書き出し先の名前を安全にする処理（`safeBase`）と、JSON を断片に分けて書く処理（`PIECE`・`CHECK_JSON`・`toPieces`・`writeJson`）：上の 2 つの Workflow と `plugins/aidd/workflows/pr-review.js`。理由は `BATCH` と同じ。片方だけ直すと、もう片方で JSON が欠けたり、ブランチ名の記号がコマンドとして動いたりする。同じ内容かは、CI の `.github/scripts/audit-report.test.js` が確かめる
- オプションの値を読む式（`paren`・`val`）と、語の終わりの文字（`end`）：`guard-destructive.sh`（上の表の組）と `plugins/project/skills/terraform/files/.claude/hooks/guard-terraform.sh`。フックは 1 ファイルずつ配り、共通の処理を読み込めないため、同じ式を写して持つ。片方だけ直すと、もう片方に同じ見逃しが残る
- 行末の `\`・バッククォートで分けた行をつなぐ処理（`joined`）：上の 2 つと、`plugins/project/skills/gas/files/.claude/hooks/guard-clasp.sh`・`.claude/hooks/guard-claude-mention.sh`。理由は同じ

## 組の片方を編集したとき

- もう片方にも同じ変更を入れるべきか検討する。プラグイン固有の事情が無い限り、同じ変更を入れる
- 入れない場合は、理由をユーザーに伝える。ずらしたままにすると決めたら、表の「意図的な差分」に何がなぜ違うかを書く
- push 前の `/marketplace-update` の機械チェック（`check.py` の `duplicated-files`）が、組の内容が一致しているかを検査する。「意図的な差分」が「なし」でない組は、先頭の frontmatter を除いた本文を比べる。本文の差分は、理由を書いても WARN のまま残る

## 組を増やす・減らすとき

- 新しく重複ファイルを作ったら、表に行を足し、frontmatter の `paths` にも両方のパスを足す
- 組の片方を移動・削除したら、表と `paths` を直す
