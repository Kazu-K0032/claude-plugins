#!/usr/bin/env bash
# PreToolUse hook: Terraform の実行の決まり（.claude/rules/terraform.md）を守らせる。
# Claude が実行してよいのは fmt・validate・init・plan（-out で保存するもの）まで。
# インフラや state（インフラの今の状態の記録）を変えるコマンドは、人が実行する。
# settings.json の deny はルールの形に当たるコマンドしか止めず、-chdir を付けた実行や bash -c 経由の実行が抜けるため、フックで検出する。
#
# カスタマイズ方針:
#   止めるサブコマンドを足すときは、下の deny_patterns 配列に追記する。判定は grep -E の正規表現で行う。

# エラーで即座に止めるための厳格モード。-E は、関数（deny など）の中の失敗でも、下の ERR のトラップを動かすため
set -Eeuo pipefail

# terraform を呼ぶコマンドかもしれないのに判定できないときは、止める。exit 2 以外で失敗すると、Claude Code は操作をそのまま進めるため
trap 'echo "guard-terraform.sh が判定できなかったため止めた（jq が無い、など）。jq を入れるか、人に実行を頼むこと。" >&2; exit 2' ERR

# terraform と、サブコマンドの前に置けるオプション（-chdir=<ディレクトリ> など）までに当たる正規表現
tf='(^|[^[:alnum:]_-])terraform([[:space:]]+-[^[:space:]]+)*[[:space:]]+'
# サブコマンドの語の終わり。空白・行末のほか ; & | ( ) < > } でも区切る。terraform apply;echo・(terraform apply)・PowerShell の & {terraform apply} を見逃さないため
end='([[:space:];&|()<>}]|$)'
# オプションの値。引用符・$( )・バッククォートの中の空白も、値の一部として読む。-chdir="infra/My Project" を見逃さないため。
# $( ) の入れ子は 3 段まで読む（paren）。バッククォートは組でだけ読む。1 つずつ読むと、次の組までの間のコマンドも値に入るため
paren='\([^()]*\)'
paren="\\(([^()]|$paren)*\\)"
paren="\\(([^()]|$paren)*\\)"
val="(\\\\*\"[^\"]*\"|'[^']*'|\\\$$paren|\`[^\`]*\`|\\\\.|[^[:space:];&|\"'\`\\\\])+"
# -chdir の指定。"-chdir=infra/My Project" のように、オプションごと引用符で囲んだ形も読む
chdir="(\\\\*\"-chdir=[^\"]*\"|'-chdir=[^']*'|(\\\\*\"-chdir\\\\*\"|'-chdir'|-chdir)=)($val)?"

# 照合は、パイプにせずヒアストリングで渡す。grep が一致した時点で終わると printf が失敗し、pipefail でパイプ全体が失敗になり、長いコマンドを見逃すため

# terraform の語が入力のどこにも無ければ、jq を使わずに素通りさせる。jq が無い環境で、terraform と関係ないコマンドまで止めないため。
# JSON の中では改行・タブが \n・\t と書かれる。前も後ろも \n・\t のことがあるため、語だけで見る（空白の並びは、取り出した後の $tf で見る）。
# terra"form" のような形も拾うため、引用符・バッククォート・\ を取り除いた入力でも見る。
# terra\<改行>form のように行末の \ で分けた形も拾うため、JSON の中の \\\n（行末の \ と改行）を消した入力も並べる
input=$(cat)
entry=$input$'\n'${input//\\\\\\n/}
entry_unquoted=$(tr -d "\"'\`\\\\" <<<"$entry")
grep -qE '(^|[^[:alnum:]_-]|\\[nrt])terraform([^[:alnum:]_-]|$)' <<<"$entry" ||
  grep -qE '(^|[^[:alnum:]_-])terraform([^[:alnum:]_-]|$)' <<<"$entry_unquoted" || exit 0

# 渡された JSON からコマンド文字列を取り出し、コマンドが無ければ即座に素通りさせる。Monitor の WebSocket を見張る形には、コマンドが無い
command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
[ -z "$command" ] && exit 0

# 照合は 1 行ずつのため、行末の \（PowerShell はバッククォート）で分けた行は、つないだ形も並べる。
# 元の形も残すのは、つなぐことで当たらなくなる形を作らないため
joined=${command//$'\r'/}
joined=${joined//\\$'\n'/}
joined=${joined//\`$'\n'/ }
text=$command$'\n'$joined

# 照合には、引用符・バッククォート・\ を取り除いた文字列を使う。terraform "apply"・ap"ply"・\apply のように、シェルが同じ語にする形も止めるため。
# -chdir の値を読んで除いた形も並べる。$tf は値を空白までしか読まず、-chdir="infra/My Project" apply を見逃すため
unquote() { tr -d "\"'\`\\\\"; }
normalized=$(printf '%s' "$text" | unquote; echo; printf '%s' "$text" | sed -E "s/terraform([\"']*[[:space:]]+$chdir)+/terraform/g" | unquote)

# terraform を呼ばないコマンドは素通りさせる
grep -qE "$tf" <<<"$normalized" || exit 0

# 理由に入れるコマンドは、先頭 1000 文字までにする。長すぎると jq --arg が失敗し、止められないため
shown=$command
if [ "${#command}" -gt 1000 ]; then
  shown="${command:0:1000} …（${#command} 文字のうち、先頭 1000 文字までを示した）"
fi

# 理由を添えて実行を止める
deny() {
  jq -n --arg reason "$1" '{
  hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: $reason
  }
  }'
  exit 0
}

deny_patterns=(
# 保存した plan を実際のインフラへ反映する。plan の中身を人が確かめてから、人が実行する
'apply'
# 全リソースを削除する
'destroy'
# 既存のリソースを state に取り込む。取り込む先を誤ると、次の apply で作り直しや削除が起きる
'import'
# state を実際のインフラに合わせて書き換える（apply -refresh-only と同じ）
'refresh'
# 次の apply で作り直す印を、state に付ける・外す
'(taint|untaint)'
# backend のロックを強制解除する。別の人が apply している最中だと state が壊れる
'force-unlock'
# テストのために本物のリソースを作り、消す
'test'
# state を直接書き換える
'state[[:space:]]+(push|rm|mv|replace-provider)'
# workspace を消す。その workspace の state も消える
'workspace[[:space:]]+delete'
)

for p in "${deny_patterns[@]}"; do
  if grep -qE "${tf}${p}${end}" <<<"$normalized"; then
    deny "Terraform でインフラや state を変えるコマンドは、人が実行する: $shown
Claude は terraform plan -out=tfplan までを行い、plan の結果を示して、人に terraform apply tfplan を頼むこと。"
  fi
done

# init で state を別の backend へ移すと、移す先を誤ったときに state が失われる
if grep -qE "${tf}init${end}" <<<"$normalized" &&
  grep -qE '[[:space:]]-(migrate-state|force-copy)([[:space:]=;&|()<>}]|$)' <<<"$normalized"; then
  deny "state を移す terraform init は、人が実行する: $shown"
fi

# plan は保存して、人が中身を確かめた plan だけを apply する。-target は一部だけを反映し、設定と実際のずれに気づけなくなる
if grep -qE "${tf}plan${end}" <<<"$normalized"; then
  if grep -qE '[[:space:]]-target(=|[[:space:]])' <<<"$normalized"; then
    deny "terraform plan で -target を使わない: $shown
一部だけを反映すると、設定と実際のずれに気づけなくなる。復旧などの例外の場面では、人が実行する。"
  fi
  if ! grep -qE '[[:space:]]-out(=|[[:space:]])' <<<"$normalized"; then
    deny "terraform plan は -out=tfplan で plan を保存すること: $shown
例: terraform plan -out=tfplan"
  fi
fi

# workspace の切り替えはインフラを変えないが、誤った workspace のまま plan すると別の環境の plan ができる。
# workspace で環境を分けている既存の構成では plan に要るため、止めずに承認を求める。
# 同じコマンドの中の止める操作を先に判定するため、最後に置く
if grep -qE "${tf}workspace[[:space:]]+select${end}" <<<"$normalized"; then
  jq -n --arg reason "terraform workspace を切り替える: $shown
切り替え先が、作業する環境の workspace かを確かめてから承認すること。" '{
  hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: $reason
  }
  }'
fi

exit 0
