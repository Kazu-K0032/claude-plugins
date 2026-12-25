#!/usr/bin/env bash
# commit-batch.sh（aidd の commit の一括コミットの本体）のテスト。
# mktemp -d に使い捨てのリポジトリを作り、その中で実際にコミットして、コミットの中身・止まり方・続きからの再開を確かめる。
# 履歴を書くスクリプトのため、直すたびに確かめる。手元の Claude は流さず、CI か人が流す（P1）。
# plugin-checks.yml の check ジョブが流す。手元では .claude/skills/marketplace-update/SKILL.md の手順 6 のとおりに流す。
#
# 使い方: test-commit-batch.sh <commit-batch.sh のパス>
# 終了コード: 0 = 全件が期待どおり、1 = 期待と違うものがある（引数の誤りを含む）

set -uo pipefail

if [ "$#" -ne 1 ] || [ ! -f "$1" ]; then
  echo "使い方: $0 <commit-batch.sh のパス>" >&2
  exit 1
fi
runner="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# 利用者の設定（署名・フック・既定のブランチ）に左右されないようにする
export GIT_CONFIG_GLOBAL=/dev/null
export GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

branch=issues/5-sample
dir=tmp/issues-5-sample/commit
total=0
failed=0

check() {
  total=$((total + 1))
  if [ "$2" != "$3" ]; then
    failed=$((failed + 1))
    echo "NG: $1"
    echo "    期待: $(printf '%s' "$2" | tr '\n' '|')"
    echo "    実際: $(printf '%s' "$3" | tr '\n' '|')"
  fi
}

# 使い捨てのリポジトリを作り、作業ブランチに移る。$1 = 名前
new_repo() {
  repo="$work/$1"
  git init -q -b main "$repo"
  cd "$repo" || exit 1
  printf 'tmp/\ntmp.md\n.fail-*\n' >.gitignore
  for f in a b c r d; do
    echo "$f" >"$f.txt"
  done
  seq 1 20 | sed 's/^/line/' >p.txt
  git add -A
  git commit -q -m init
  git switch -q -c "$branch"
  mkdir -p "$dir"
  : >tmp.md
  base=$(git rev-parse HEAD)
  lines=()
}

# メッセージのファイルを書き、tmp.md に同じ文を足す。$1 = 番号、$2 = subject
msg() {
  printf '%s\n\nWhy:\n- テスト %s\n' "$2" "$1" >"$dir/T_$1.txt"
  { echo "コミット $1"; echo; echo '```bash'; cat "$dir/T_$1.txt"; echo '```'; echo; } >>tmp.md
}

# batch_commit の引数を 1 行足す
add_line() {
  lines+=("$1")
}

# <ts>_commit.sh を書く（batch-script.md の形）
write_script() {
  {
    echo '#!/usr/bin/env bash'
    echo "runner=\"$runner\""
    echo 'source "$runner"'
    echo "batch_start \"$branch\" \"$base\""
    for l in "${lines[@]}"; do
      echo "batch_commit $l"
    done
    echo 'batch_run "$@"'
  } >"$dir/T_commit.sh"
}

# スクリプトを実行し、終了コードを返す。出力は log に残す
run() {
  bash "$dir/T_commit.sh" "$@" >"$work/log" 2>&1
}

subjects() {
  git log --reverse --format=%s "$base..HEAD"
}

files_of() {
  git show --no-renames --name-only --format= "$1" | sort
}

# 1. コミットが 1 個。一覧に無い変更は残る
new_repo single
echo a2 >a.txt
echo new >n.txt
echo c2 >c.txt
msg 1 "docs: 1 つ目"
add_line '"T_1.txt" -- "a.txt" "n.txt"'
write_script
run
check "1 個: 終了コード" 0 "$?"
check "1 個: subject" "docs: 1 つ目" "$(subjects)"
check "1 個: ファイル" "$(printf 'a.txt\nn.txt')" "$(files_of HEAD)"
check "1 個: メッセージ" "$(cat "$dir/T_1.txt")" "$(git log -1 --format=%B)"
check "1 個: 一覧に無い変更が残る" " M c.txt" "$(git status --short)"

# 2. コミットが複数
new_repo multi
echo a2 >a.txt
echo b2 >b.txt
echo c2 >c.txt
msg 1 "feat: a"
msg 2 "fix: b と c"
add_line '"T_1.txt" -- "a.txt"'
add_line '"T_2.txt" -- "b.txt" "c.txt"'
write_script
run
check "複数: 終了コード" 0 "$?"
check "複数: subject" "$(printf 'feat: a\nfix: b と c')" "$(subjects)"
check "複数: 1 つ目のファイル" "a.txt" "$(files_of HEAD~1)"
check "複数: 2 つ目のファイル" "$(printf 'b.txt\nc.txt')" "$(files_of HEAD)"
check "複数: 変更が残らない" "" "$(git status --short)"

# 3. 2 つ目が pre-commit で落ち、直してから再実行すると、1 つ目を飛ばして続きから進む
new_repo resume
cat >.git/hooks/pre-commit <<'EOF'
#!/bin/sh
if [ -f .fail-commit ] && git diff --cached --name-only | grep -qx b.txt; then
  echo "pre-commit: 落とす" >&2
  exit 1
fi
EOF
chmod +x .git/hooks/pre-commit
: >.fail-commit
echo a2 >a.txt
echo b2 >b.txt
msg 1 "feat: a"
msg 2 "feat: b"
add_line '"T_1.txt" -- "a.txt"'
add_line '"T_2.txt" -- "b.txt"'
write_script
run
check "再開: 1 回目は止まる" 1 "$?"
check "再開: 1 回目は 1 つ目だけ" "feat: a" "$(subjects)"
rm .fail-commit
run
check "再開: 2 回目の終了コード" 0 "$?"
check "再開: 二重にならず続きから" "$(printf 'feat: a\nfeat: b')" "$(subjects)"

# 4. 済んだコミットのファイルを直してから実行すると、コミットせずに止まる
echo a3 >a.txt
echo c2 >c.txt
head_before=$(git rev-parse HEAD)
run
check "済んだのに変更: 止まる" 1 "$?"
check "済んだのに変更: コミットしない" "$head_before" "$(git rev-parse HEAD)"
check "済んだのに変更: 番号を知らせる" 1 "$(grep -c 'コミット 1' "$work/log")"

# 5. パッチで分けたファイルが、決めたコミットに分かれて入る
new_repo patch
sed -i.bak 's/^line2$/line2-first/' p.txt
git diff -- p.txt >"$dir/T_1.patch"
sed -i.bak 's/^line19$/line19-second/' p.txt
rm p.txt.bak
echo b2 >b.txt
msg 1 "feat: p の前半と b"
msg 2 "feat: p の後半"
add_line '"T_1.txt" --patch "T_1.patch" -- "b.txt"'
add_line '"T_2.txt" -- "p.txt"'
write_script
run
check "パッチ: 終了コード" 0 "$?"
check "パッチ: 1 つ目のファイル" "$(printf 'b.txt\np.txt')" "$(files_of HEAD~1)"
check "パッチ: 1 つ目に前半だけ" "+line2-first" "$(git show --format= HEAD~1 -- p.txt | grep '^+line')"
check "パッチ: 2 つ目に後半だけ" "+line19-second" "$(git show --format= HEAD -- p.txt | grep '^+line')"
check "パッチ: 変更が残らない" "" "$(git status --short)"

# 6. 名前を変えたファイル・消したファイル
new_repo rename
mv r.txt r2.txt
rm d.txt
echo a2 >a.txt
msg 1 "refactor: 名前を変えて消す"
msg 2 "feat: a"
add_line '"T_1.txt" -- "r.txt" "r2.txt" "d.txt"'
add_line '"T_2.txt" -- "a.txt"'
write_script
run
check "名前の変更と削除: 終了コード" 0 "$?"
check "名前の変更と削除: 1 つ目のファイル" "$(printf 'd.txt\nr.txt\nr2.txt')" "$(files_of HEAD~1)"
check "名前の変更と削除: 消えた" "" "$(git ls-files d.txt r.txt)"
check "名前の変更と削除: 変更が残らない" "" "$(git status --short)"

# 7. 違うブランチでは、何もせずに止まる
new_repo branch
echo a2 >a.txt
echo b2 >b.txt
git add b.txt
msg 1 "feat: a"
add_line '"T_1.txt" -- "a.txt"'
write_script
git switch -q -c other
run
check "違うブランチ: 止まる" 1 "$?"
check "違うブランチ: コミットしない" "$base" "$(git rev-parse HEAD)"
check "違うブランチ: ステージを変えない" "b.txt" "$(git diff --cached --name-only)"

# 8. tmp.md と違うメッセージでは、何もせずに止まる
git switch -q "$branch"
sed -i.bak 's/feat: a/feat: A/' tmp.md
run
check "tmp.md と違う: 止まる" 1 "$?"
check "tmp.md と違う: コミットしない" "$base" "$(git rev-parse HEAD)"
check "tmp.md と違う: ステージを変えない" "b.txt" "$(git diff --cached --name-only)"

# 9. --dry-run では、コミットもステージも変わらない
mv tmp.md.bak tmp.md
run --dry-run
check "--dry-run: 終了コード" 0 "$?"
check "--dry-run: コミットしない" "$base" "$(git rev-parse HEAD)"
check "--dry-run: ステージを変えない" "b.txt" "$(git diff --cached --name-only)"
check "--dry-run: 入るファイルを示す" 1 "$(grep -c '^    a.txt$' "$work/log")"

echo
if [ "$failed" -eq 0 ]; then
  echo "結果: OK（$total 件）"
  exit 0
fi
echo "結果: NG（$total 件のうち $failed 件が期待と違う）"
exit 1
