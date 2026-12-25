#!/usr/bin/env bash
#
# 一括コミットの本体。commit が tmp/<ブランチ名>/commit/<ts>_commit.sh に書くスクリプトから source で読む。
# 実行するのは人で、Claude は実行しない（P1）。push はしない。書き方は skills/commit/batch-script.md
#
# 使い方（<ts>_commit.sh の中）:
#   source <このファイル>
#   batch_start <ブランチ名> <下書きを書いたときの HEAD>
#   batch_commit <メッセージのファイル> [--patch <パッチのファイル>] -- <ファイル>...
#   batch_run "$@"    # --dry-run を付けると、確かめと一覧だけを示し、ステージは変えない
#
# 終了コード: 0 = 終わった（--dry-run を含む）、1 = 止まった
#
# bash 3.2（macOS 標準）でも動くよう、連想配列・mapfile は使わない

# 下書きの情報を受け取る。$1 = ブランチ名、$2 = 下書きを書いたときの HEAD
batch_start() {
  BATCH_BRANCH=$1
  BATCH_BASE=$2
  # メッセージとパッチは、呼んだスクリプト（<ts>_commit.sh）と同じフォルダから読む
  BATCH_DIR=$(cd "$(dirname "${BASH_SOURCE[1]}")" && pwd)
  BATCH_N=0
  BATCH_MSG=()
  BATCH_PATCH=()
  BATCH_FILES=()
}

# コミットを 1 つ足す。ファイルは改行で区切って持つ
batch_commit() {
  local msg=$1 patch="" files="" f
  shift
  if [ "${1:-}" = "--patch" ]; then
    patch=$2
    shift 2
  fi
  if [ "${1:-}" = "--" ]; then
    shift
  fi
  for f in "$@"; do
    files="$files$f"$'\n'
  done
  BATCH_MSG[BATCH_N]=$msg
  BATCH_PATCH[BATCH_N]=$patch
  BATCH_FILES[BATCH_N]=$files
  BATCH_N=$((BATCH_N + 1))
}

batch_fail() {
  echo "❌ $*" >&2
  echo "コミットはしていません。" >&2
  exit 1
}

# i 番目のコミットのファイルを、配列 batch_paths に入れる
batch_paths_of() {
  local line
  batch_paths=()
  while IFS= read -r line; do
    if [ -n "$line" ]; then
      batch_paths+=("$line")
    fi
  done <<EOF
${BATCH_FILES[$1]}
EOF
}

# i 番目のコミットのファイルに、HEAD からの変更（ステージ・作業ツリー・追跡していないファイル）があれば出す
batch_changes_of() {
  batch_paths_of "$1"
  # ファイルが無い（パッチだけの）コミットでは見ない。パスを渡さないと、リポジトリ全体を見るため
  if [ "${#batch_paths[@]}" -eq 0 ]; then
    return 0
  fi
  git -c core.quotepath=false status --porcelain --untracked-files=all -- "${batch_paths[@]}"
}

batch_subject_of() {
  head -n 1 "$BATCH_DIR/${BATCH_MSG[$1]}" | tr -d '\r'
}

# 始める前の確かめ。1 つでも違えば、ステージにも触れずに止まる
batch_check() {
  local branch i msg patch tmp_md body state

  if ! git rev-parse -q --verify HEAD >/dev/null; then
    batch_fail "まだコミットが 1 つもありません。tmp.md の手順でコミットしてください。"
  fi
  branch=$(git symbolic-ref -q --short HEAD) || batch_fail "ブランチにいません（detached HEAD）。$BATCH_BRANCH に移ってから実行してください。"
  if [ "$branch" != "$BATCH_BRANCH" ]; then
    batch_fail "今のブランチ（$branch）が、下書きを書いたブランチ（$BATCH_BRANCH）と違います。"
  fi
  # git reset で、途中の状態が消えることがあるため
  for state in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
    if [ -e "$(git rev-parse --git-path "$state")" ]; then
      batch_fail "マージ・リベース・cherry-pick の途中です。終えてから実行してください。"
    fi
  done
  if ! git merge-base --is-ancestor "$BATCH_BASE" HEAD 2>/dev/null; then
    batch_fail "下書きを書いたときの HEAD（$BATCH_BASE）が、今の履歴にありません。/aidd:commit で下書きを作り直してください。"
  fi
  if [ "$BATCH_N" -eq 0 ]; then
    batch_fail "コミットが 1 つも並んでいません。"
  fi

  tmp_md="$(git rev-parse --show-toplevel)/tmp.md"
  if [ ! -f "$tmp_md" ]; then
    batch_fail "tmp.md がありません。/aidd:commit で下書きを作り直してください。"
  fi
  body=$(tr -d '\r' <"$tmp_md")

  for ((i = 0; i < BATCH_N; i++)); do
    msg=${BATCH_MSG[$i]}
    patch=${BATCH_PATCH[$i]}
    if [ ! -f "$BATCH_DIR/$msg" ]; then
      batch_fail "コミット $((i + 1)) のメッセージのファイルがありません: $BATCH_DIR/$msg"
    fi
    if [ -n "$patch" ] && [ ! -f "$BATCH_DIR/$patch" ]; then
      batch_fail "コミット $((i + 1)) のパッチがありません: $BATCH_DIR/$patch"
    fi
    if [ -z "$(batch_subject_of "$i")" ]; then
      batch_fail "コミット $((i + 1)) のメッセージの 1 行目が空です: $msg"
    fi
    # tmp.md だけを直したときに、直す前の文でコミットしないため
    case "$body" in
      *"$(tr -d '\r' <"$BATCH_DIR/$msg")"*) ;;
      *) batch_fail "コミット $((i + 1)) のメッセージ（$msg）が、tmp.md の文と違います。tmp.md を直したときは、/aidd:commit で下書きを作り直してください。" ;;
    esac
  done
}

# コミットごとに、何をするかを決めて batch_action に入れる（done・skip・commit）。
# 済んだのに変更が残っているコミットがあれば、何もコミットせずに止まる
batch_classify() {
  local i subjects subject changes conflict=0
  subjects=$(git log --format=%s "$BATCH_BASE..HEAD")
  batch_action=()
  for ((i = 0; i < BATCH_N; i++)); do
    subject=$(batch_subject_of "$i")
    changes=$(batch_changes_of "$i")
    if printf '%s\n' "$subjects" | grep -Fqx -- "$subject"; then
      if [ -n "$changes" ]; then
        echo "❌ コミット $((i + 1))（$subject）は済んでいますが、ファイルに変更が残っています。" >&2
        printf '%s\n' "$changes" | sed 's/^/    /' >&2
        conflict=1
      fi
      batch_action[i]=done
    elif [ -z "$changes" ] && [ -z "${BATCH_PATCH[$i]}" ]; then
      batch_action[i]=skip
    else
      batch_action[i]=commit
    fi
  done
  if [ "$conflict" -eq 1 ]; then
    echo "" >&2
    echo "同じコミットが二重にできないよう、止めました。コミットはしていません。" >&2
    echo "残った変更は、/aidd:commit で新しい下書きにしてください。" >&2
    exit 1
  fi
}

batch_show_plan() {
  local i p
  for ((i = 0; i < BATCH_N; i++)); do
    case ${batch_action[$i]} in
      done) echo "コミット $((i + 1)): 済み（飛ばす） — $(batch_subject_of "$i")" ;;
      skip) echo "コミット $((i + 1)): 変更なし（飛ばす） — $(batch_subject_of "$i")" ;;
      commit)
        echo "コミット $((i + 1)): コミットする — $(batch_subject_of "$i")"
        if [ -n "${BATCH_PATCH[$i]}" ]; then
          echo "    パッチ: ${BATCH_PATCH[$i]}"
        fi
        batch_paths_of "$i"
        for p in ${batch_paths[@]+"${batch_paths[@]}"}; do
          echo "    $p"
        done
        ;;
    esac
  done
}

# i 番目のコミットを作る。失敗したら、続きから進める案内を出して止まる
batch_do_commit() {
  local i=$1 p add=()
  local resume="直してから、同じコマンドをもう一度実行すれば、済んだコミットを飛ばして続きから進みます。"
  git reset -q || batch_fail "コミット $((i + 1)) の前の git reset に失敗しました。"
  if [ -n "${BATCH_PATCH[$i]}" ]; then
    if ! git apply --cached "$BATCH_DIR/${BATCH_PATCH[$i]}"; then
      echo "❌ コミット $((i + 1)) のパッチを当てられませんでした: ${BATCH_PATCH[$i]}" >&2
      echo "$resume" >&2
      exit 1
    fi
  fi
  # 変更の無いパス（名前を変えた片方が既に入っているなど）は、git add が pathspec の誤りで止まるため渡さない
  batch_paths_of "$i"
  for p in ${batch_paths[@]+"${batch_paths[@]}"}; do
    if [ -n "$(git status --porcelain --untracked-files=all -- "$p")" ]; then
      add+=("$p")
    fi
  done
  if [ "${#add[@]}" -gt 0 ]; then
    if ! git add -- "${add[@]}"; then
      echo "❌ コミット $((i + 1)) の git add に失敗しました。" >&2
      echo "$resume" >&2
      exit 1
    fi
  fi
  if ! git commit -q -F "$BATCH_DIR/${BATCH_MSG[$i]}"; then
    echo "" >&2
    echo "❌ コミット $((i + 1))（$(batch_subject_of "$i")）で止まりました（コミット前の検査に落ちたなど）。" >&2
    echo "$resume" >&2
    exit 1
  fi
  batch_created+=("$(git log --oneline -1)")
}

# 確かめ・見分け・コミットを順に行う。--dry-run なら、見分けた一覧を示して終わる
batch_run() {
  local dry=0 arg i
  for arg in "$@"; do
    case $arg in
      --dry-run) dry=1 ;;
      *) batch_fail "知らない引数です: $arg（使えるのは --dry-run だけ）" ;;
    esac
  done
  cd "$(git rev-parse --show-toplevel)" || batch_fail "リポジトリの中で実行してください。"

  batch_check
  batch_classify

  if [ "$dry" -eq 1 ]; then
    batch_show_plan
    echo ""
    echo "--dry-run のため、コミットもステージの変更もしていません。"
    return 0
  fi

  batch_created=()
  for ((i = 0; i < BATCH_N; i++)); do
    case ${batch_action[$i]} in
      done) echo "コミット $((i + 1)): 済み（飛ばす） — $(batch_subject_of "$i")" ;;
      skip) echo "コミット $((i + 1)): 変更なし（飛ばす） — $(batch_subject_of "$i")" ;;
      commit) batch_do_commit "$i" ;;
    esac
  done

  echo ""
  if [ "${#batch_created[@]}" -eq 0 ]; then
    echo "作ったコミットはありません。"
  else
    echo "作ったコミット:"
    printf '  %s\n' "${batch_created[@]}"
  fi
  echo ""
  echo "残っている変更:"
  git status --short
  echo ""
  echo "push はしていません。"
}
