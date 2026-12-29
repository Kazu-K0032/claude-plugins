#!/usr/bin/env bash
# Claude Code のツール呼び出しの ID の接頭辞（toolu）を、スペルチェックが誤字とみなさないようにする
# cspell:ignore toolu
# guard-claude-mention.sh のテスト。起動語を含むコメントが止まり、それ以外が素通りすることを確かめる。
# 止める側だけを見ると、ガードが広がりすぎても気づけず、通す側だけを見ると、見逃しに気づけないため。
# plugin-checks.yml の check ジョブが流す。手元では .claude/skills/marketplace-update/SKILL.md の手順 6 のとおりに流す。
#
# 使い方: test-guard-claude-mention.sh <フックのパス>...
# 経路: jq があれば、通常の PATH と、jq を隠した PATH の両方で動かす。jq が無ければ、jq なしの経路だけを動かす
# 判定: deny・ask = 終了コード 0 で permissionDecision がその値。pass = 終了コード 0 で出力が空。
#   jq なしの経路では、フックはコメントを書くコマンドに見えるものを ask にするため、ケースごとに期待を分けて書く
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

# jq を隠した PATH を作る。フックが jq なしの経路で使うコマンド（cat・grep）だけを置く。
# 元のコマンドを呼ぶラッパーにするのは、Git Bash ではシンボリックリンクが複製になり、DLL が見つからずに動かないため。
# 本文のファイルも、同じ一時フォルダに置く
work_dir=$(mktemp -d)
trap 'rm -r "$work_dir"' EXIT
no_jq_dir=$work_dir/bin
mkdir "$no_jq_dir"
for tool in cat grep; do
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

# 起動語を含む本文のファイルと、含まないファイル
mention_file=$work_dir/mention.md
plain_file=$work_dir/plain.md
printf '確認をお願いします。\n@claude\n' > "$mention_file"
printf '確認をお願いします。\n' > "$plain_file"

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

# Claude Code が PreToolUse のフックへ渡す形に近い入力を作る。$1 = ツール名、$2 = tool_input の JSON。
# cwd は、本文のファイルを置いた一時フォルダにする。フックは、相対パスのファイルをこのフォルダから読むため
make_input() {
  printf '{"session_id":"00000000-0000-0000-0000-000000000000","transcript_path":"/home/user/.claude/projects/-home-user-project/00000000-0000-0000-0000-000000000000.jsonl","cwd":"%s","permission_mode":"default","hook_event_name":"PreToolUse","tool_name":"%s","tool_input":%s,"tool_use_id":"toolu_test"}' "$(json_string "$work_dir")" "$1" "$2"
}

# フックを動かし、結果（deny・ask・pass・終了コード・それ以外の説明）を返す。$1 = 経路、$2 = フック、$3 = 入力
run_hook() {
  local out rc
  if [ "$1" = jq ]; then
    out=$(printf '%s' "$3" | bash "$2")
  else
    out=$(printf '%s' "$3" | PATH="$no_jq_dir" "$BASH" "$2")
  fi
  rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "終了コード $rc"
  elif [ -z "$out" ]; then
    echo pass
  elif decision_is deny "$out"; then
    echo deny
  elif decision_is ask "$out"; then
    echo ask
  else
    echo "deny・ask 以外の出力"
  fi
}

# 出力が、permissionDecision が $1 の JSON かを確かめる。jq があれば、JSON として読めるかも確かめる
decision_is() {
  if command -v jq >/dev/null 2>&1; then
    printf '%s' "$2" | jq -e --arg d "$1" '.hookSpecificOutput.permissionDecision == $d' >/dev/null 2>&1
  else
    printf '%s' "$2" | grep -qE "\"permissionDecision\"[[:space:]]*:[[:space:]]*\"$1\""
  fi
}

# ケース。期待は、jq ありの経路と jq なしの経路で分けて書く
expects=()
expects_no_jq=()
tools=()
labels=()
inputs=()
# $1 = jq ありの期待、$2 = jq なしの期待、$3 = ツール名、$4 = コマンド
add() {
  expects+=("$1")
  expects_no_jq+=("$2")
  tools+=("$3")
  labels+=("$4")
  inputs+=("{\"command\":\"$(json_string "$4")\"}")
}
# 長いコマンド。短いコマンドの次の行に、echo を 6000 行（約 140KB）続ける。
# 短いと、直す前のフックでも止まることがあり、直ったかを見分けられないため。引数は add と同じ
long_tail=$(printf '\necho %05d long-command' $(seq 6000))
add_long() {
  expects+=("$1")
  expects_no_jq+=("$2")
  tools+=("$3")
  labels+=("$4（次の行に echo を 6000 行）")
  inputs+=("{\"command\":\"$(json_string "$4$long_tail")\"}")
}
# コマンドを持たない入力。$1 = jq ありの期待、$2 = jq なしの期待、$3 = ツール名、$4 = 表示名、$5 = tool_input の JSON
add_raw() {
  expects+=("$1")
  expects_no_jq+=("$2")
  tools+=("$3")
  labels+=("$4")
  inputs+=("$5")
}

# 止める：起動語を含むコメント
add deny ask Bash 'gh issue comment 1 --body "@claude 確認をお願いします"'
add deny ask Bash 'gh pr comment 2 -b "@claude"'
add deny ask PowerShell 'gh issue comment 1 --body "@claude"'
add deny ask Bash 'gh api repos/o/r/issues/1/comments -f body="@claude"'
add deny ask Bash "gh issue comment 1 --body-file $mention_file"
# 止める：本文のファイルを、相対パス・body=@<ファイル>・$(cat <ファイル>) で渡す形
add deny ask Bash 'gh issue comment 1 --body-file mention.md'
add deny ask Bash 'gh api repos/o/r/issues/1/comments -F body=@mention.md'
add deny ask Bash 'gh issue comment 1 --body "$(cat mention.md)"'
# 止める：長いコマンド
add_long deny ask Bash 'gh issue comment 1 --body "@claude 確認をお願いします"'
# 止める：行末の \（PowerShell はバッククォート）で行を分けた形・CRLF で分けた形
add deny ask Bash $'gh issue \\\ncomment 1 --body "@claude"'
add deny ask PowerShell $'gh issue `\ncomment 1 --body "@claude"'
add deny ask Bash $'gh issue \\\r\ncomment 1 --body "@claude"'
add deny ask PowerShell $'gh issue `\r\ncomment 1 --body "@claude"'

# 通す：起動語を含まないコメント・別の名前・コメント以外の書き込み
add pass ask Bash 'gh issue comment 1 --body "確認をお願いします"'
add pass ask Bash 'gh issue comment 1 --body "@claude-bot は別の名前"'
add pass ask Bash "gh issue comment 1 --body-file $plain_file"
add pass ask Bash 'gh issue comment 1 --body-file plain.md'
add pass ask Bash 'gh api repos/o/r/issues/1/comments -F body=@plain.md'
add_long pass ask Bash 'gh issue comment 1 --body "確認をお願いします"'
add pass pass Bash 'gh issue create --title x --body "@claude"'
add pass pass Bash 'git status'
add_raw pass pass Monitor 'Monitor の WebSocket（コマンドなし）' '{"ws":{"url":"wss://events.example.com/stream"},"description":"deploy events","timeout_ms":300000}'

total=0
failed=0
for mode in "${modes[@]}"; do
  for hook in "$@"; do
    echo "## 経路: $mode / フック: $hook"
    for i in "${!expects[@]}"; do
      label=${labels[$i]//$'\n'/\\n}
      label=${label//$'\r'/\\r}
      expected=${expects[$i]}
      [ "$mode" = no-jq ] && expected=${expects_no_jq[$i]}
      actual=$(run_hook "$mode" "$hook" "$(make_input "${tools[$i]}" "${inputs[$i]}")")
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
