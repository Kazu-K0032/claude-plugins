#!/usr/bin/env bash
# PreToolUse hook: GAS の実行の決まり（.claude/rules/gas-clasp.md の「clasp で反映する場合」）を守らせる。
# Claude が実行してよいのは、状態を見るだけのコマンド（status・list・logs・open など）まで。
# Apps Script 側へ反映する・取り込む・認証するコマンドは、人が実行する。
# settings.json の deny はルールの形に当たるコマンドしか止めず、npx 経由や -P（--project）を挟んだ実行、bash -c 経由の実行が抜けるため、フックで検出する。
#
# カスタマイズ方針:
#   止めるサブコマンドを足すときは、下の deny_patterns 配列に追記する。判定は grep -E の正規表現で行う。

# エラーで即座に止めるための厳格モード。-E は、関数（deny など）の中の失敗でも、下の ERR のトラップを動かすため
set -Eeuo pipefail

# clasp を呼ぶコマンドかもしれないのに判定できないときは、止める。exit 2 以外で失敗すると、Claude Code は操作をそのまま進めるため
trap 'echo "guard-clasp.sh が判定できなかったため止めた（jq が無い、など）。jq を入れるか、人に実行を頼むこと。" >&2; exit 2' ERR

# 照合は、パイプにせずヒアストリングで渡す。grep が一致した時点で終わると printf が失敗し、pipefail でパイプ全体が失敗になり、長いコマンドを見逃すため

# clasp の語が入力のどこにも無ければ、jq を使わずに素通りさせる。jq が無い環境で、clasp と関係ないコマンドまで止めないため。
# JSON の中では改行・タブが \n・\t と書かれるため、その直後の clasp も拾う。cl"asp" のような形も拾うため、引用符・バッククォート・\ を取り除いた入力でも見る。
# cl\<改行>asp のように行末の \ で分けた形も拾うため、JSON の中の \\\n（行末の \ と改行）を消した入力も並べる
input=$(cat)
entry=$input$'\n'${input//\\\\\\n/}
entry_unquoted=$(tr -d "\"'\`\\\\" <<<"$entry")
grep -qE '(^|[^[:alnum:]_-]|\\[nrt])clasp([^[:alnum:]_-]|$)' <<<"$entry" ||
  grep -qE '(^|[^[:alnum:]_-])clasp([^[:alnum:]_-]|$)' <<<"$entry_unquoted" || exit 0

# 渡された JSON からコマンド文字列を取り出し、コマンドが無ければ即座に素通りさせる。Monitor の WebSocket を見張る形には、コマンドが無い
command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
[ -z "$command" ] && exit 0

# 照合は 1 行ずつのため、行末の \（PowerShell はバッククォート）で分けた行は、つないだ形も並べる。
# 元の形も残すのは、つなぐことで当たらなくなる形を作らないため
joined=${command//$'\r'/}
joined=${joined//\\$'\n'/}
joined=${joined//\`$'\n'/ }
text=$command$'\n'$joined

# 照合には、引用符・バッククォート・\ を取り除いた文字列を使う。clasp "push"・p"ush"・\push のように、シェルが同じ語にする形も止めるため
normalized=$(tr -d "\"'\`\\\\" <<<"$text")

# clasp を呼ばないコマンドは素通りさせる
grep -qE '(^|[^[:alnum:]_-])clasp([^[:alnum:]_-]|$)' <<<"$normalized" || exit 0

# 理由に入れるコマンドは、先頭 1000 文字までにする。長すぎると jq --arg が失敗し、止められないため
shown=$command
if [ "${#command}" -gt 1000 ]; then
  shown="${command:0:1000} …（${#command} 文字のうち、先頭 1000 文字までを示した）"
fi

# clasp と、サブコマンドの前に置けるオプション（-P <ディレクトリ>・--user <名前> など）までに当たる正規表現。
# 同じコマンドの区切り（; & |）は越えない。別のコマンドの単語に当たらないようにするため
clasp='(^|[^[:alnum:]_-])clasp([^;&|]*[[:space:]])?'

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
# Apps Script 側のコードを、手元のコードで上書きする
'push'
# 手元のコードを、Apps Script 側の内容で上書きする。push していない手元の変更が消える
'pull'
# 認証情報（.clasprc.json）を作る・消す
'(login|logout)'
# Apps Script のプロジェクトを作る、または別のプロジェクトのコードを手元へ取り込む
'(create|create-script|clone|clone-script)'
# デプロイ（公開中の版）を作る・消す。Web アプリやアドオンの利用者に影響する
'(deploy|undeploy|create-deployment|delete-deployment)'
# 版（変更できない保存点）を作る。作った版は消せない
'(version|create-version)'
# Apps Script 側の関数を実行する。メールの送信やシートの書き換えなど、実際の処理が動く
'(run|run-function)'
# Apps Script 側のプロジェクトを消す
'(delete|delete-script)'
# 使う Google の API を有効・無効にする
'apis[[:space:]]+(enable|disable)'
)

for p in "${deny_patterns[@]}"; do
  # サブコマンドの直後が英数字・_・- でなければ当てる。bash -c 'clasp push'; ls のように、区切りが続く形も止めるため
  if grep -qE "${clasp}${p}([^[:alnum:]_-]|$)" <<<"$normalized"; then
    deny "clasp で Apps Script 側へ反映・取り込み・認証をするコマンドは、人が実行する: $shown
Claude はコードの編集までを行い、人に clasp push などの実行を頼むこと。"
  fi
done

exit 0
