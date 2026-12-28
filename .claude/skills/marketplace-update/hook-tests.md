# フックのテストの流し方

`SKILL.md` の手順 6 で、フックのテストを手元で流すときに読む。順に流すと 10 分を超えることがあるため、バックグラウンドで並列に流す。

```bash
bash .github/scripts/test-guard-destructive.sh .claude/hooks/guard-destructive.sh
bash .github/scripts/test-guard-destructive.sh plugins/project/skills/init-repo/files/.claude/hooks/guard-destructive.sh
bash .github/scripts/test-guard-terraform.sh plugins/project/skills/terraform/files/.claude/hooks/guard-terraform.sh
bash .github/scripts/test-guard-clasp.sh plugins/project/skills/gas/files/.claude/hooks/guard-clasp.sh
bash .github/scripts/test-guard-claude-mention.sh .claude/hooks/guard-claude-mention.sh
```

- 1 行ずつ、別の実行に分けてよい。どの行も、ほかの行の結果を使わないため
- パスは、変数にまとめずに書く。シェルの変数は別の実行に引き継がれず、分けて流すと空になり、テストが動かずに失敗するため
- どの行も、出力の最後が「結果: OK」なら通っている
- フックのテストを増やしたら、ここと `.github/workflows/plugin-checks.yml` の両方に足す
