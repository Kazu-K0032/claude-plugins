#!/usr/bin/env bash
# PreToolUse hook: 破壊的コマンドを検出し承認をエスカレーションする。
# データ消失・課金影響・履歴破壊を伴う操作を対象にする。
# rm・git clean・git push --force は settings.json の deny でも止めているが、deny はルールの形に
# 当たるコマンドしか止めず、bash -c などを経由した実行は止まらない。そのため、ここでも検出する。
# Bash・PowerShell・Monitor のツールから呼ぶ（settings.json の matcher）。どれもコマンドは tool_input.command に入る。
# Monitor はコマンドを裏で動かし続けるツールで、Bash と同じシェルで動く。WebSocket を見張る形にはコマンドが無く、素通りさせる。
#
# カスタマイズ方針:
#   プロジェクト固有の破壊的操作（クラウド CLI の delete 系・本番ホストへの SSH 等）は
#   下部の patterns 配列に追記する。判定は grep -iE の正規表現で行う。
#   当てる先は、引用符・バッククォート・\ を取り除いたコマンドにする。パターンには引用符を書かない。
#   PowerShell はコマンド名・オプションの大文字小文字を区別しないため、大文字小文字を区別せずに判定する。

# エラーで即座に止めるための厳格モード
set -euo pipefail

# 判定できないときは、承認に回す。exit 2 以外で失敗すると、Claude Code は操作をそのまま進めるため。
# jq が無くても返せるよう、JSON は printf で組む
ask_fallback() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"guard-destructive.sh: %s。削除・変更される対象を列挙し、実データを含まないか確認してから承認すること。"}}\n' "$1"
  exit 0
}
trap 'ask_fallback "判定の途中で失敗した"' ERR

# 渡された JSON からコマンド文字列を取り出し、コマンドが無ければ即座に素通りさせる。
# jq が無いときは、"command" の文字列を sed で取り出し、当たったものだけ承認に回す。全コマンドで承認を求めると、確かめずに承認する癖がつくため。
# JSON 全体に当てると、末尾のオプション（rm a.txt -rf）の後ろに JSON の閉じ括弧が続いて当たらず、ほかの項目にも当たるため、取り出してから当てる。
# 取り出せないときは、JSON 全体に当てる。判定できないときは止める側に倒すため。
# JSON の中では改行・タブが \n・\t と書かれ、直後の語とつながるため、空白に戻してから当てる。
# 照合は 1 行ずつのため、行末の \（PowerShell はバッククォート）で分けた行は、つないだ形も並べる。
# 元の形も残すのは、つなぐことで当たらなくなる形を作らないため
input=$(cat)
if command -v jq >/dev/null 2>&1; then
  command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
  [ -z "$command" ] && exit 0
  joined=${command//$'\r'/}
  joined=${joined//\\$'\n'/}
  joined=${joined//\`$'\n'/ }
  text=$command$'\n'$joined
else
  command=$(printf '%s' "$input" | sed -nE 's/.*"command"[[:space:]]*:[[:space:]]*"(([^"\]|[\].)*)".*/\1/p')
  if [ -z "$command" ]; then
    command=$input
  fi
  # JSON の中では、行末の \ と改行は \\\n と書かれる
  command=$(printf '%s\n%s' "$command" "$(printf '%s' "$command" | sed 's/\\\\\\n//g')" | sed 's/\\[nrt]/ /g')
  text=$command
fi

# 照合には、引用符・バッククォート・\ を取り除いた文字列を使う。rm "-rf"・"rm" -rf・r\m のように、シェルが同じ語にする形も検出するため。
# git とサブコマンドの間に置けるオプション（-C <場所>・-c <設定>・--git-dir=<場所>・--no-pager など）は除く。
# git -C . restore のように挟むと、git restore の形のパターンに当たらず、確認なしで通るため。
# オプションの値は、引用符・$( )・バッククォートの中の空白も、値の一部として読む。git -C "My Project" reset --hard を見逃さないため。
# $( ) の入れ子は 3 段まで読む（paren）。バッククォートは組でだけ読む。1 つずつ読むと、次の組までの間のコマンドも値に入るため。
# 引用符を除く前と後の両方で除く。前に除くと引用符で囲んだ値を読め、後に除くと git" -C ... のように引用符で分けた形を読めるため
paren='\([^()]*\)'
paren="\\(([^()]|$paren)*\\)"
paren="\\(([^()]|$paren)*\\)"
val="(\\\\*\"[^\"]*\"|'[^']*'|\\\$$paren|\`[^\`]*\`|\\\\.|[^[:space:];&|\"'\`\\\\])+"
# オプションは、"-C"・"--work-tree=/p/My Project" のように引用符で囲んだ形も読む。引用符は両側がそろった形だけを読む。
# 片側だけでも読むと、後ろの別の引用符までの間のコマンドも値に入るため
opt='(-C|-c|--git-dir|--work-tree|--namespace|--config-env|--attr-source)'
opt="($opt|\\\\*\"$opt\\\\*\"|'$opt')"
flag='(-[pP]|--[a-z][a-z-]*)'
flag="($flag(=$val)?|\\\\*\"$flag(=[^\"]*)?\\\\*\"($val)?|'$flag(=[^']*)?'($val)?)"
git_opts="(^|[^[:alnum:]_-])[Gg][Ii][Tt][\"']*([[:space:]]+($opt([[:space:]]+|=)$val|$flag))+"
strip_opts() { sed -E "s/$git_opts/\\1git/g"; }
unquote() { tr -d "\"'\`\\\\"; }
normalized=$(printf '%s' "$text" | unquote | strip_opts; echo; printf '%s' "$text" | strip_opts | unquote)

# オプションは語として当てる。語の途中で当てると、ブランチ名（issues/12-fix-typo）にも当たるため。
# 語の終わりは、空白・行末のほか ; & | ( ) < > } でも区切る。rm -rf;echo・(git push --force)・PowerShell の & {git push --force} を見逃さないため。
# PowerShell は -Recurse:$true のように : で値を付けられるため、: も語の終わりにする
end='([[:space:];&|()<>}]|$)'
end_ps='([[:space:]:;&|()<>}]|$)'
# オプションの手前は、同じコマンドの中（; & | の手前まで）を探す。オプションはファイル名の後ろにも置けるため。
# リダイレクト（2>&1・&>log）の & は越えて探す。rm 2>&1 -rf build を見逃さないため
pre='(([^;&|]|>&|&>)*[[:space:]])?'

# git・rm は、長いオプションを先頭の数文字に略せる（--forc・--har など）ため、略した形も含める
patterns=(
# -r・-R・-f（--recursive・--force）のどれかが付いた rm。再帰削除・強制削除はファイル復元ができない
'(^|[^[:alnum:]_-])rm[[:space:]]+'"$pre"'(-[a-zA-Z]*[rRf][a-zA-Z]*|--r[a-z]*|--f[a-z]*)'"$end"
# PowerShell の Remove-Item と、その別名（ri・del・erase・rd・rmdir）に -Recurse・-Force が付いたもの。
# PowerShell はオプションを先頭の数文字に略せる（-r・-fo など）ため、略した形も含める。-Recurse:$true の形も当たる
# 略した形の recu・forc は辞書に無い語のため、PR のスペルチェック（cspell）が誤字として出す。検出から外す。cspell:ignore recu forc
'(^|[^[:alnum:]_-])(remove-item|ri|del|erase|rd|rmdir)[[:space:]]+'"$pre"'-(r|re|rec|recu|recur|recurs|recurse|fo|for|forc|force)'"$end_ps"
# ステージング・ワーキングツリーをコミットに強制リセットする。未コミット変更が消える。
# 語の終わりは見ない。PowerShell の & {git reset --hard} のように、} や , が続く形も当てるため（git clean も同じ）。
# --h だけでも --hard として動く。ヘルプを出すだけの --help は当てない
'git[[:space:]]+reset[[:space:]]+'"$pre"'--h(a|[^[:alnum:]-]|$)'
# 未コミットの変更を作業ツリーから戻す。消した変更は履歴に残らず、戻せない。
# ブランチを切り替えるだけの checkout・switch は当てない。ファイル名だけを渡す形（git checkout a.txt）はブランチ名と見分けられず、当たらない。
# restore は --staged だけの形（ステージから外すだけ）も当たる
'git[[:space:]]+checkout[[:space:]]+'"$pre"'(--|\.|-[a-zA-Z]*f[a-zA-Z]*|--f[a-z]*)'"$end"
'git[[:space:]]+switch[[:space:]]+'"$pre"'(-[a-zA-Z]*f[a-zA-Z]*|--f[a-z]*|--di[a-z-]*)'"$end"
'git[[:space:]]+restore'"$end"
# Git の設定を書き換える。core.hooksPath などで、フックを外せる。Edit(./.git/**) の deny は git コマンドに効かないため、ここで見る。
# 値を書く形（キーと値の 2 つを渡す）と、消す・足す・開いて直すオプションに当てる。読むだけの形（git config user.name）は当てない。
# 略した形（--unset-a・--remove・--ed など）は、読むだけの --url・--regexp に当たらない範囲で当てる
'git[[:space:]]+config([[:space:]]+-[^[:space:];&|]+)*[[:space:]]+[^-[:space:];&|][^[:space:];&|]*[[:space:]]+[^-[:space:];&|]'
'git[[:space:]]+config[[:space:]]+'"$pre"'(--un[a-z-]*|--a(dd?)?|--re[pnm][a-z-]*|--ed[a-z]*|-e)'"$end"
# 未追跡ファイルを強制削除する。-f で復元できないファイルが消える
'git[[:space:]]+clean[[:space:]]+'"$pre"'(-[a-zA-Z]*f|--f)'
# リモートブランチを強制上書きする・消す。他者のコミットや履歴が失われる。
# -d・--delete はブランチを消し、--mirror・--prune は手元に無いブランチを消す
'git[[:space:]]+push[[:space:]]+'"$pre"'(-[a-zA-Z]*[fd][a-zA-Z]*|--for[a-z-]*(=[^[:space:];&|()<>]*)?|--de[a-z]*|--m[a-z]*|--pru[a-z]*)'"$end"
# +main は強制上書き、:old-branch はブランチを消す指定
'git[[:space:]]+push[[:space:]]+'"$pre"'[+:][^[:space:];&|()<>]'
)

# 照合は、パイプにせずヒアストリングで渡す。grep が一致した時点で終わると printf が失敗し、pipefail でパイプ全体が失敗になり、長いコマンドを見逃すため
for p in "${patterns[@]}"; do
if grep -qiE "$p" <<<"$normalized"; then
    command -v jq >/dev/null 2>&1 || ask_fallback "jq が無く、JSON から簡易に取り出したコマンドで判定した。破壊的な操作の可能性がある"
    # 理由に入れるコマンドは、先頭 1000 文字までにする。長すぎると jq --arg が失敗し、理由を返せないため
    shown=$command
    if [ "${#command}" -gt 1000 ]; then
      shown="${command:0:1000} …（${#command} 文字のうち、先頭 1000 文字までを示した）"
    fi
    jq -n --arg cmd "$shown" '{
    hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: ("破壊的操作の可能性: " + $cmd + "\n削除・変更される対象を列挙し、実データ（本番環境・データベース等）を含まないか確認してから承認すること。")
    }
    }'
    exit 0
fi
done
exit 0
