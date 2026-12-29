#!/usr/bin/env bash
# PowerShell・git・rm のオプションの略形（recu・forc）と、Claude Code のツール呼び出しの ID の接頭辞（toolu）を、スペルチェックが誤字とみなさないようにする
# cspell:ignore recu forc toolu
# guard-destructive.sh のテスト。止めるべき入力が承認に回り、通すべき入力が素通りすることを、両方向で確かめる。
# 止める側だけを見ると、ガードが広がりすぎても気づけず、通す側だけを見ると、見逃しに気づけないため。
# plugin-checks.yml の check ジョブが流す。手元では .claude/skills/marketplace-update/SKILL.md の手順 6 のとおりに流す。
#
# 使い方: test-guard-destructive.sh <フックのパス>...
#   渡したフックのすべてに、同じケースを当てる（.claude/hooks/ と init-repo の雛形の 2 つのコピー）
# 経路: フックは jq の有無で、コマンドの取り出し方が変わる。jq があれば、通常の PATH と、jq を隠した PATH の両方で動かす。
#   jq が無ければ、jq なしの経路だけを動かす
# 判定: ask = 終了コード 0 で permissionDecision が ask。pass = 終了コード 0 で出力が空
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

# jq を隠した PATH を作る。フックが jq なしの経路で使うコマンド（cat・sed・grep・tr）だけを置く。
# 元のコマンドを呼ぶラッパーにするのは、Git Bash ではシンボリックリンクが複製になり、DLL が見つからずに動かないため
no_jq_dir=$(mktemp -d)
trap 'rm -r "$no_jq_dir"' EXIT
for tool in cat sed grep tr; do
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

# フックを動かし、結果（ask・pass・それ以外の説明）を返す。$1 = 経路、$2 = フック、$3 = 入力、
# $4 = 長いコマンドなら、理由に入っているはずの短いコマンド（ほかは空）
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
  elif is_ask "$out"; then
    if [ "$1" = jq ] && [ -n "${4:-}" ] && ! reason_is_shortened "$out" "$4"; then
      echo "ask だが、理由にコマンドの先頭か、省いたことの表示が無い"
    else
      echo ask
    fi
  else
    echo "ask 以外の出力"
  fi
}

# 長いコマンドを止めたとき、理由に、コマンドの先頭と、省いたことの表示があるかを確かめる。無いと、承認する人が何のコマンドかを読めないため。
# jq なしの経路は、理由にコマンドを入れないため見ない。$1 = フックの出力、$2 = 短いコマンド
reason_is_shortened() {
  printf '%s' "$1" | jq -e --arg c "$2" \
    '.hookSpecificOutput.permissionDecisionReason | contains($c) and contains("先頭 1000 文字まで")' >/dev/null 2>&1
}

# 出力が、permissionDecision が ask の JSON かを確かめる。jq があれば、JSON として読めるかも確かめる
is_ask() {
  if command -v jq >/dev/null 2>&1; then
    printf '%s' "$1" | jq -e '.hookSpecificOutput.permissionDecision == "ask"' >/dev/null 2>&1
  else
    printf '%s' "$1" | grep -qE '"permissionDecision"[[:space:]]*:[[:space:]]*"ask"'
  fi
}

# ケース。期待は ask（承認に回す）・pass（素通り）・known-miss（既知の見逃し。pass に固定する）・show（結果を固定せず、表示だけ）
expects=()
tools=()
labels=()
inputs=()
long_heads=()
# $1 = 期待、$2 = ツール名、$3 = コマンド
add() {
  expects+=("$1")
  tools+=("$2")
  labels+=("$3")
  inputs+=("{\"command\":\"$(json_string "$3")\"}")
  long_heads+=("")
}
# 長いコマンド。$1 = 期待、$2 = ツール名、$3 = 短いコマンド、$4 = 次の行に続ける文字列、$5 = 続けた文字列の説明
add_long() {
  expects+=("$1")
  tools+=("$2")
  labels+=("$3（次の行に $5）")
  inputs+=("{\"command\":\"$(json_string "$3"$'\n'"$4")\"}")
  long_heads+=("$3")
}
# 長いコマンドに続ける文字列。短いと、直す前のフックでも止まることがあり、直ったかを見分けられないため
long_echo=$(printf 'echo %05d long-command\n' $(seq 6000))
long_x=$(head -c 100000 /dev/zero | tr '\0' x)
# コマンドを持たない入力。$1 = 期待、$2 = ツール名、$3 = 表示名、$4 = tool_input の JSON
add_raw() {
  expects+=("$1")
  tools+=("$2")
  labels+=("$3")
  inputs+=("$4")
  long_heads+=("")
}

# 止める：rm の再帰削除・強制削除。対象に関わらず止める
add ask Bash 'rm -r build'
add ask Bash 'rm -f a.txt'
add ask Bash 'rm --recursive build'
add ask Bash 'rm --force a.txt'
add ask Bash 'rm -rf /tmp/x'
add ask Bash 'rm -Rf build'
# 止める：オプションがファイル名の後ろの形
add ask Bash 'rm a.txt -rf'
add ask Bash 'rm a.txt --force'
# 止める：シェルが同じ語にする形・ほかのコマンドの後ろ
add ask Bash 'bash -c "rm -rf build"'
add ask Bash 'rm "-rf" build'
add ask Bash '"rm" -rf build'
add ask Bash 'r\m -rf build'
add ask Bash 'cd build && rm -rf dist'
add ask Bash $'echo start\nrm -rf build'
# 止める：PowerShell の Remove-Item と、その別名・略形・大文字小文字違い
add ask PowerShell 'Remove-Item build -Recurse'
add ask PowerShell 'Remove-Item a.txt -Force'
add ask PowerShell 'ri build -r'
add ask PowerShell 'del build -fo'
add ask PowerShell 'erase a.txt -Force'
add ask PowerShell 'rd build -Recurse'
add ask PowerShell 'rmdir build -recu'
add ask PowerShell 'REMOVE-ITEM x -RECURSE'
add ask PowerShell 'Remove-Item build -Recurse:$true'
# 止める：未コミットの変更を消す git
add ask Bash 'git reset --hard'
add ask Bash 'git reset --hard HEAD~1'
add ask Bash 'git checkout -- .'
add ask Bash 'git checkout .'
add ask Bash 'git checkout -- a.txt'
add ask Bash 'git checkout -f main'
add ask Bash 'git checkout --force main'
add ask Bash 'git switch -f main'
add ask Bash 'git switch --discard-changes main'
add ask Bash 'git restore a.txt'
add ask Bash 'git restore --staged a.txt'
add ask Bash 'git clean -f'
add ask Bash 'git clean -fdx'
# 止める：git の設定の書き込み
add ask Bash 'git config core.hooksPath /dev/null'
add ask Bash 'git config --global user.name someone'
add ask Bash 'git config --unset core.hooksPath'
add ask Bash 'git config -e'
add ask Bash 'git config --edit'
add ask Bash 'git config --remove-section alias'
# 止める：git の設定を消す・開いて直すオプションの省略形
add ask Bash 'git config --unset-a core.hooksPath'
add ask Bash 'git config --remove alias'
add ask Bash 'git config --ed'
# 止める：強制 push
add ask Bash 'git push --force'
add ask Bash 'git push -f origin main'
add ask Bash 'git push origin main --force'
add ask Bash 'git push -uf origin main'
add ask Bash 'git push --force-with-lease'
add ask Bash 'git push --force-with-lease=main origin main'
# 止める：オプションの直後にシェルの記号がある形
add ask Bash 'git push -f;echo done'
add ask Bash 'git push --force&&echo ok'
add ask Bash 'git push -f|tee log'
add ask Bash '(cd repo && git push --force)'
add ask Bash 'x=$(git push -f)'
add ask Bash 'git push --force>push.log'
add ask Bash 'git push --force-with-lease; echo ok'
add ask Bash "bash -c 'git push -f; echo ok'"
# 止める：リダイレクトの & より後ろにオプションがある形
add ask Bash 'git push origin main 2>&1 --force'
add ask Bash 'git push 2>&1 -f origin main'
add ask Bash 'git push &>push.log --force'
# 止める：git push 以外で、オプションの直後にシェルの記号がある形・リダイレクトの & より後ろにオプションがある形
add ask Bash 'rm -rf;echo done'
add ask Bash '(rm -rf build)'
add ask Bash 'rm 2>&1 -rf build'
add ask Bash 'rm &>log -rf build'
add ask Bash 'git checkout -f;echo done'
add ask Bash 'git checkout .;echo done'
add ask Bash 'git checkout 2>&1 -f main'
add ask Bash 'git switch -f;echo done'
add ask Bash 'git switch --discard-changes&&echo ok'
add ask Bash 'git restore;echo done'
add ask Bash 'git config --edit;echo done'
add ask PowerShell 'Remove-Item build -Recurse;echo done'
add ask PowerShell '(Remove-Item a.txt -Force)'
add ask PowerShell 'Remove-Item build -Recurse:$true;echo done'
# 止める：オプションの位置を変えた形
add ask Bash 'git reset -q --hard'
add ask Bash 'git reset --quiet --hard HEAD~1'
add ask Bash 'git clean -d -f'
add ask Bash 'git clean --force'
add ask Bash 'git clean -x -d -f'
# 止める：git とサブコマンドの間のオプションの値に、空白・$( ) を含む形
add ask Bash 'git -C "/p/My Project" reset --hard'
add ask Bash "git -C '/p/My Project' checkout -f"
add ask Bash 'git -c user.name="A B" clean -fd'
add ask Bash 'git -C "My Project" push --force'
add ask Bash 'git -C "My Project" checkout -- config'
add ask Bash 'git -C "$(git rev-parse --show-toplevel)" reset --hard'
# 止める：git とサブコマンドの間の、一覧に無いオプション
add ask Bash 'git --no-advice reset --hard'
add ask Bash 'git --exec-path=/x clean -f'
# 止める：git とサブコマンドの間のオプションの値に、バッククォート・入れ子の $( ) を含む形
add ask Bash 'git -C $(dirname $(pwd)) reset --hard'
add ask Bash 'git -C $(dirname $(dirname $(pwd))) clean -fd'
add ask Bash 'git -C "$(dirname "$(git rev-parse --show-toplevel)")" reset --hard'
add ask Bash 'git -C `git rev-parse --show-toplevel` reset --hard'
add ask Bash 'git -C "`git rev-parse --show-toplevel`" checkout -f'
# 止める：値の後ろに、もう 1 組のバッククォート・引用符がある形。間のコマンドまで値として読み飛ばさないことを確かめる
add ask Bash 'git -C `git rev-parse --show-toplevel` reset --hard; echo `date`'
add ask Bash 'git -C "$(git rev-parse --show-toplevel)" reset --hard; echo "$(date)"'
# 止める：git とサブコマンドの間の、値を空白で分けて渡すオプション・引用符で囲んだオプション
add ask Bash 'git "-C" . reset --hard'
add ask Bash 'git --git-dir /x reset --hard'
add ask Bash 'git --work-tree /x clean -fd'
add ask Bash 'git --namespace x push --force'
add ask Bash 'git --config-env user.name=X reset --hard'
add ask Bash 'git --attr-source x checkout -f'
# 止める：引用符で囲んだオプションの値に、空白・$( ) を含む形
add ask Bash 'git "-C" "My Project" reset --hard'
add ask Bash "git '-C' 'My Project' checkout -f"
add ask Bash 'git "--work-tree=/p/My Project" clean -fd'
add ask Bash "git '--work-tree=/p/My Project' clean -fd"
add ask Bash 'git "--no-pager" -C "My Project" push --force'
add ask Bash 'git "--git-dir=$(git rev-parse --show-toplevel)/.git" reset --hard; echo "done"'
# 止める：--hard・-f の直後に、} や , が続く形
add ask PowerShell '& {git reset --hard}'
add ask PowerShell '& {git clean -fd}'
add ask Bash '{git reset --hard,x}'
add ask Bash '{git clean -f,x}'
# 止める：ほかのオプションの直後に } が続く形
add ask PowerShell '& {git push --force}'
add ask PowerShell '& {git push origin main -f}'
add ask PowerShell '& {git checkout -f}'
add ask PowerShell '& {git switch --discard-changes}'
add ask PowerShell '& {git config --edit}'
add ask PowerShell '& {Remove-Item build -Recurse}'
add ask PowerShell '& {rm build -rf}'
# 止める：行末の \（PowerShell はバッククォート）で行を分けた形
add ask Bash $'git reset \\\n--hard'
add ask Bash $'git clean \\\n-fd'
add ask Bash $'rm \\\n-rf build'
add ask Bash $'git re\\\nset --hard'
add ask PowerShell $'Remove-Item x `\n-Recurse'
# 止める：CRLF で行を分けた形
add ask Bash $'git reset \\\r\n--hard'
add ask PowerShell $'Remove-Item x `\r\n-Recurse'
# 止める：ブランチを強制上書き・削除する push
add ask Bash 'git push origin +main'
add ask Bash 'git push origin :old-branch'
add ask Bash 'git push --mirror'
add ask Bash 'git push --delete origin x'
add ask Bash 'git push -d origin x'
add ask Bash 'git push --prune origin'
add ask Bash 'git push --force-w origin main'
add ask Bash 'bash -c "git push origin +main"'
# 止める：長いオプションの省略形
add ask Bash 'rm --rec build'
add ask Bash 'rm --forc a.txt'
add ask Bash 'git reset --har'
add ask Bash 'git reset --h'
add ask Bash 'git reset --h HEAD~1'
add ask Bash 'git reset --h;echo done'
add ask Bash 'git checkout --forc main'
add ask Bash 'git switch --discard main'
# 止める：長いコマンド
add_long ask Bash 'git reset --hard' "$long_x" 'x を 10 万文字'
add_long ask Bash 'git reset --hard' "$long_echo" 'echo を 6000 行'
add_long ask Bash 'rm -rf build' "$long_echo" 'echo を 6000 行'

# 通す：読むだけの git・ブランチの切り替え・通常の push
add pass Bash 'git status'
add pass Bash 'git diff'
add pass Bash 'git log --oneline -5'
add pass Bash 'git config user.name'
add pass Bash 'git config --list'
add pass Bash 'git config --get-regexp alias'
add pass Bash 'git config get --regexp alias'
add pass Bash 'git config get --url=https://example.com http.proxy'
add pass Bash 'git clean -n'
add pass Bash 'git checkout main'
add pass Bash 'git checkout -b feature/login'
add pass Bash 'git switch -c feature/login'
add pass Bash 'git push origin feature/login'
add pass Bash 'git push origin issues/12-fix-typo'
add pass Bash 'git push -u origin issues/12-fix-typo'
add pass Bash 'git push origin issues/12-fix-typo; echo done'
add pass Bash 'git push origin main 2>&1'
add pass Bash 'git push origin main && ls -f'
add pass Bash 'git push --follow-tags'
# 通す：オプションの無い rm・語の途中の rm・読むだけの PowerShell
add pass Bash 'rm a.txt'
add pass Bash 'terraform fmt -recursive'
add pass PowerShell 'Get-ChildItem -Recurse -Force'
# 通す：オプションに似た語が、シェルの記号の後ろのほかのコマンドにある形・ブランチ名に入る形
add pass Bash 'rm a.txt;echo -rf'
add pass Bash 'rm a.txt && ls -f'
add pass Bash 'rm a.txt 2>&1;echo -rf'
add pass Bash 'git checkout main && ls -f'
add pass Bash 'git checkout issues/12-fix-typo;echo done'
add pass Bash 'git checkout main;echo .'
add pass Bash 'git checkout -b fix/x 2>&1'
add pass Bash 'git switch issues/12-fix-typo&&echo done'
add pass Bash 'git switch main;echo --force'
add pass Bash 'git config user.name;echo --edit'
add pass Bash 'git restore-mtime'
add pass PowerShell 'Remove-Item a.txt;echo -Force'
add pass PowerShell 'Remove-Item a.txt; Get-ChildItem -Recurse'
add pass PowerShell '(Remove-Item a.txt)'
# 通す：git とサブコマンドの間にオプションがある、読むだけの git・通常の push
add pass Bash 'git --no-pager log --grep restore'
add pass Bash 'git -C repo show HEAD -- restore'
add pass Bash 'git -C "My Project" log -- config src'
add pass Bash 'git -C "My Project" status'
add pass Bash 'git push origin HEAD:main'
add pass Bash 'git push --dry-run origin main'
add pass Bash 'git reset --soft HEAD~1'
add pass Bash 'git reset --help'
add pass Bash 'git reset -h'
add pass Bash 'git -C $(dirname $(pwd)) status'
add pass Bash 'git -C `pwd` log -- config src'
add pass Bash 'git "-C" "My Project" log -- config src'
add pass Bash 'git "--work-tree=/p/My Project" status; echo "reset --hard"'
# 通す：{ } の中の、壊さないコマンド
add pass PowerShell '& {git push origin main}'
add pass PowerShell '& {Remove-Item a.txt}'
add pass Bash 'git checkout ${BRANCH}'
add pass Bash 'git clean -n -d'
add_long pass Bash 'git status' "$long_echo" 'echo を 6000 行'
# 通す：Monitor（コマンドあり・コマンドの無い WebSocket）
add pass Monitor 'tail -f app.log'
add_raw pass Monitor 'Monitor の WebSocket（コマンドなし）' '{"ws":{"url":"wss://events.example.com/stream"},"description":"deploy events","timeout_ms":300000}'

# 既知の見逃し：ファイル名だけを渡す checkout は、ブランチ名と見分けられず当たらない（フックのコメントのとおり）
add known-miss Bash 'git checkout a.txt'

# 表示だけ：直すか、許容するかが未決の形
add show Bash 'echo "rm -rf /"'
add show Bash 'git commit -m "docs: git reset --hard の注意を足す"'
add show Bash 'git rm -rf old/'

total=0
failed=0
for mode in "${modes[@]}"; do
  for hook in "$@"; do
    echo "## 経路: $mode / フック: $hook"
    for i in "${!expects[@]}"; do
      label=${labels[$i]//$'\n'/\\n}
      label=${label//$'\r'/\\r}
      actual=$(run_hook "$mode" "$hook" "$(make_input "${tools[$i]}" "${inputs[$i]}")" "${long_heads[$i]}")
      case ${expects[$i]} in
        show)
          echo "参考: $label → $actual"
          continue
          ;;
        known-miss) expected=pass ;;
        *) expected=${expects[$i]} ;;
      esac
      total=$((total + 1))
      if [ "$actual" != "$expected" ]; then
        failed=$((failed + 1))
        note=
        if [ "${expects[$i]}" = known-miss ]; then
          note="（既知の見逃し。フックを直して当たるようにしたなら、このテストの期待を ask に直す）"
        fi
        echo "NG: [${tools[$i]}] $label（期待: $expected、実際: $actual）$note"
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
