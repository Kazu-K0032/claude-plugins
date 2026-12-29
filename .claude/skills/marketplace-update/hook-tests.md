# フックのテストの流し方

`SKILL.md` の手順 6 で、フックに止める入力と通す入力を当てるテストを流すときに読む。

## 流すコマンド

```bash
bash .github/scripts/test-guard-destructive.sh .claude/hooks/guard-destructive.sh plugins/project/skills/init-repo/files/.claude/hooks/guard-destructive.sh
bash .github/scripts/test-guard-terraform.sh plugins/project/skills/terraform/files/.claude/hooks/guard-terraform.sh
bash .github/scripts/test-guard-clasp.sh plugins/project/skills/gas/files/.claude/hooks/guard-clasp.sh
bash .github/scripts/test-guard-claude-mention.sh .claude/hooks/guard-claude-mention.sh
```

## 流し方

- 順に流すと 10 分を超えることがあるため、手元では 1 行ずつバックグラウンドで並列に流す
- 各行は、ほかの行に頼らずに動く。変数を使わずパスをそのまま書いているのは、行を分けて流すと変数が別の実行に引き継がれず、空のパスでテストが動かずに失敗するため。コマンドを足すときも、変数を使わない
- 同じコマンドは、PR でも `.github/workflows/plugin-checks.yml` の「フックのテスト」が動かす。フックのテストを増やしたら、ここと `plugin-checks.yml` の両方に足す
