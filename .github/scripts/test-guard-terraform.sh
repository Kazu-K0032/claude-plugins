#!/usr/bin/env bash
# Claude Code のツール呼び出しの ID の接頭辞（toolu）と、plan の保存先の名前（tfplan）を、スペルチェックが誤字とみなさないようにする
# cspell:ignore toolu tfplan
# guard-terraform.sh のテスト。止めるべき入力が止まり、通すべき入力が素通りし、workspace の切り替えが承認に回ることを確かめる。
# 止める側だけを見ると、ガードが広がりすぎても気づけず、通す側だけを見ると、見逃しに気づけないため。
# plugin-checks.yml の check ジョブが流す。手元では .claude/skills/marketplace-update/SKILL.md の手順 6 のとおりに流す。
#
# 使い方: test-guard-terraform.sh <フックのパス>...
# 経路: jq があれば、通常の PATH と、jq を隠した PATH の両方で動かす。jq が無ければ、jq なしの経路だけを動かす
# 判定: deny・ask = 終了コード 0 で permissionDecision がその値。pass = 終了コード 0 で出力が空。
#   jq なしの経路では、terraform の語を含むコマンド（行末の \ をつないだ形で見る）は「終了コード 2」（判定できず止める）、含まないコマンドは pass を期待する
# 終了コード: 0 = 全件が期待どおり、1 = 期待と違うものがある（引数の誤りを含む）

set -uo pipefail

if [ "$#" -eq 0 ]; then
  echo "使い方: $0 <フックのパス>..." >&2
  exit 1
fi
for hook in "$@"; do
  if [ ! -f "$hook" ]; then
    echo "NG: フックが無い: $hook" >&2
    exit 1
  fi
done

# jq を隠した PATH を作る。フックが jq の前に使うコマンド（cat・grep・tr）だけを置く。
# 元のコマンドを呼ぶラッパーにするのは、Git Bash ではシンボリックリンクが複製になり、DLL が見つからずに動かないため
no_jq_dir=$(mktemp -d)
trap 'rm -r "$no_jq_dir"' EXIT
for tool in cat grep tr; do
  if ! tool_path=$(command -v "$tool"); then
    echo "NG: $tool が無く、jq を隠した PATH を作れない" >&2
    exit 1
  fi
  printf '#!%s\nexec "%s" "$@"\n' "$BASH" "$tool_path" > "$no_jq_dir/$tool"
  chmod +x "$no_jq_dir/$tool"
done

modes=(no-jq)
if command -v jq >/dev/null 2>&1; then
  modes=(jq no-jq)
else
  echo "注意: jq が無いため、jq ありの経路は飛ばす（CI では両方を動かす）"
fi

# JSON の文字列に入れるため、\・"・改行（CR も）・タブをエスケープする
json_string() {
  local s=$1
  s=${s//\\/\\\\}
  s=${s//\"/\\\"}
  s=${s//$'\n'/\\n}
  s=${s//$'\r'/\\r}
  s=${s//$'\t'/\\t}
  printf '%s' "$s"
}

# Claude Code が PreToolUse のフックへ渡す形に近い入力を作る。$1 = ツール名、$2 = tool_input の JSON
make_input() {
  printf '{"session_id":"00000000-0000-0000-0000-000000000000","transcript_path":"/home/user/.claude/projects/-home-user-project/00000000-0000-0000-0000-000000000000.jsonl","cwd":"/home/user/project","permission_mode":"default","hook_event_name":"PreToolUse","tool_name":"%s","tool_input":%s,"tool_use_id":"toolu_test"}' "$1" "$2"
}

# フックを動かし、結果（deny・ask・pass・終了コード・それ以外の説明）を返す。$1 = 経路、$2 = フック、$3 = 入力、
# $4 = 長いコマンドなら、理由に入っているはずの短いコマンド（ほかは空）。
# jq なしの経路で止めたときの説明（標準エラー）は、結果の表示を読みやすくするため捨てる
run_hook() {
  local out rc
  if [ "$1" = jq ]; then
    out=$(printf '%s' "$3" | bash "$2")
  else
    out=$(printf '%s' "$3" | PATH="$no_jq_dir" "$BASH" "$2" 2>/dev/null)
  fi
  rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "終了コード $rc"
  elif [ -z "$out" ]; then
    echo pass
  elif decision_is deny "$out"; then
    if [ "$1" = jq ] && [ -n "${4:-}" ] && ! reason_is_shortened "$out" "$4"; then
      echo "deny だが、理由にコマンドの先頭か、省いたことの表示が無い"
    else
      echo deny
    fi
  elif decision_is ask "$out"; then
    echo ask
  else
    echo "deny・ask 以外の出力"
  fi
}

# 長いコマンドを止めたとき、理由に、コマンドの先頭と、省いたことの表示があるかを確かめる。無いと、何のコマンドを止めたのかを読めないため。
# jq なしの経路は、理由にコマンドを入れないため見ない。$1 = フックの出力、$2 = 短いコマンド
reason_is_shortened() {
  printf '%s' "$1" | jq -e --arg c "$2" \
    '.hookSpecificOutput.permissionDecisionReason | contains($c) and contains("先頭 1000 文字まで")' >/dev/null 2>&1
}

# 出力が、permissionDecision が $1 の JSON かを確かめる。jq があれば、JSON として読めるかも確かめる
decision_is() {
  if command -v jq >/dev/null 2>&1; then
    printf '%s' "$2" | jq -e --arg d "$1" '.hookSpecificOutput.permissionDecision == $d' >/dev/null 2>&1
  else
    printf '%s' "$2" | grep -qE "\"permissionDecision\"[[:space:]]*:[[:space:]]*\"$1\""
  fi
}

# ケース。期待は jq ありの経路の結果（deny・ask・pass）。jq なしの経路の期待は、terraform の語の有無から決める
expects=()
tools=()
labels=()
commands=()
inputs=()
long_heads=()
# $1 = 期待、$2 = ツール名、$3 = コマンド
add() {
  expects+=("$1")
  tools+=("$2")
  labels+=("$3")
  commands+=("$3")
  inputs+=("{\"command\":\"$(json_string "$3")\"}")
  long_heads+=("")
}
# 長いコマンド。短いコマンドの次の行に、echo を 6000 行（約 140KB）続ける。
# 短いと、直す前のフックでも止まることがあり、直ったかを見分けられないため。$1 = 期待、$2 = ツール名、$3 = 短いコマンド
long_tail=$(printf '\necho %05d long-command' $(seq 6000))
add_long() {
  expects+=("$1")
  tools+=("$2")
  labels+=("$3（次の行に echo を 6000 行）")
  commands+=("$3$long_tail")
  inputs+=("{\"command\":\"$(json_string "$3$long_tail")\"}")
  long_heads+=("$3")
}
# コマンドを持たない入力。$1 = 期待、$2 = ツール名、$3 = 表示名、$4 = tool_input の JSON
add_raw() {
  expects+=("$1")
  tools+=("$2")
  labels+=("$3")
  commands+=("")
  inputs+=("$4")
  long_heads+=("")
}

# 止める：インフラや state を変えるサブコマンド
add deny Bash 'terraform apply tfplan'
add deny Bash 'terraform -chdir=infra/stg apply tfplan'
add deny Bash 'terraform destroy'
add deny Bash 'terraform state rm aws_s3_bucket.logs'
add deny Bash 'bash -c "terraform apply"'
add deny PowerShell 'terraform apply tfplan'
# 止める：サブコマンドの直後にシェルの記号がある形
add deny Bash 'terraform apply;echo done'
add deny Bash 'terraform destroy&&echo ok'
add deny Bash '(terraform apply)'
add deny Bash 'terraform workspace delete stg;echo done'
add deny Bash 'terraform init -migrate-state;echo done'
# 止める：サブコマンドやオプションの直後に } が続く形
add deny PowerShell '& {terraform apply}'
add deny PowerShell '& {terraform destroy}'
add deny PowerShell '& {terraform plan}'
add deny PowerShell '& {terraform init -migrate-state}'
# 止める：-out の無い plan・-target を付けた plan
add deny Bash 'terraform plan'
add deny Bash 'terraform plan;echo done'
add deny Bash 'terraform plan -target=module.vpc -out=tfplan'
# 止める：長いコマンド
add_long deny Bash 'terraform apply tfplan'
# 止める：行末の \（PowerShell はバッククォート）で行を分けた形
add deny Bash $'terraform \\\napply tfplan'
add deny Bash $'terraform state \\\nrm aws_s3_bucket.logs'
add deny Bash $'terra\\\nform apply tfplan'
add deny PowerShell $'terraform `\napply tfplan'
# 止める：CRLF で行を分けた形
add deny Bash $'terraform \\\r\napply tfplan'
add deny PowerShell $'terraform `\r\napply tfplan'
# 止める：バッククォートで囲んだ形・語の途中にバッククォートがある形
add deny Bash 'echo `terraform apply tfplan`'
add deny PowerShell 'terraform app`ly tfplan'
add deny PowerShell 'terra`form apply tfplan'
# 止める：-chdir の値に空白・$( ) を含む形
add deny Bash 'terraform -chdir="infra/My Project" apply'
add deny Bash "terraform -chdir='infra/My Project' apply"
add deny Bash 'terraform -chdir=$(git rev-parse --show-toplevel)/infra apply'
# 止める：-chdir の値に、バッククォート・入れ子の $( ) を含む形
add deny Bash 'terraform -chdir=$(dirname $(git rev-parse --show-toplevel))/infra apply'
add deny Bash 'terraform -chdir=`git rev-parse --show-toplevel`/infra apply'
add deny Bash 'terraform -chdir=`git rev-parse --show-toplevel` apply; echo `date`'
# 止める：-chdir を、オプションごと引用符で囲んだ形
add deny Bash 'terraform "-chdir=infra/My Project" destroy -auto-approve'
add deny Bash "terraform '-chdir=infra/My Project' apply"
add deny Bash 'terraform "-chdir=$(git rev-parse --show-toplevel)/infra" apply "tfplan"'
add deny Bash 'terraform "-chdir"="infra/My Project" apply'

# 通す：実行してよいコマンド・サブコマンドに似た語が、シェルの記号の後ろのほかのコマンドにある形
add pass Bash 'terraform fmt -recursive'
add pass Bash 'terraform validate'
add pass Bash 'terraform init'
add pass Bash 'terraform init;echo done'
add pass Bash 'terraform plan -out=tfplan'
add pass Bash 'terraform plan -out=tfplan;echo done'
add pass Bash 'terraform fmt;echo apply'
add pass Bash 'terraform state list|grep rm'
add pass PowerShell '& {terraform fmt}'
add pass PowerShell '& {terraform init}'
add pass PowerShell '& {terraform plan -out=tfplan}'
# 通す：行を分けた正しい形・長いコマンド・-chdir の値に空白を含む正しい形
add pass Bash $'terraform plan \\\n-out=tfplan'
add_long pass Bash 'terraform plan -out=tfplan'
add pass Bash 'terraform -chdir="infra/My Project" plan -out=tfplan'
add pass Bash 'terraform "-chdir=infra/My Project" plan -out=tfplan'
# 通す：terraform を呼ばないコマンド（jq なしの経路でも素通りする）
add pass Bash 'git status'
add pass Bash 'ls -la infra'
add_raw pass Monitor 'Monitor の WebSocket（コマンドなし）' '{"ws":{"url":"wss://events.example.com/stream"},"description":"deploy events","timeout_ms":300000}'

# 承認に回す：workspace の切り替え
add ask Bash 'terraform workspace select prod'
add ask Bash 'terraform workspace select prod;echo done'

total=0
failed=0
for mode in "${modes[@]}"; do
  for hook in "$@"; do
    echo "## 経路: $mode / フック: $hook"
    for i in "${!expects[@]}"; do
      label=${labels[$i]//$'\n'/\\n}
      label=${label//$'\r'/\\r}
      expected=${expects[$i]}
      if [ "$mode" = no-jq ]; then
        joined=${commands[$i]//\\$'\n'/}
        joined=${joined//\`/}
        case $joined in
          *terraform*) expected="終了コード 2" ;;
          *) expected=pass ;;
        esac
      fi
      actual=$(run_hook "$mode" "$hook" "$(make_input "${tools[$i]}" "${inputs[$i]}")" "${long_heads[$i]}")
      total=$((total + 1))
      if [ "$actual" != "$expected" ]; then
        failed=$((failed + 1))
        echo "NG: [${tools[$i]}] $label（期待: $expected、実際: $actual）"
      fi
    done
  done
done

echo
if [ "$failed" -eq 0 ]; then
  echo "結果: OK（$total 件）"
  exit 0
fi
echo "結果: NG（$total 件のうち $failed 件が期待と違う）"
exit 1
