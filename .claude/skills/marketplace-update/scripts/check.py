#!/usr/bin/env python3
"""マーケットプレイスの整合性チェック。

チェック対象（1〜6 は plugins/ 配下の全プラグイン、2 の基準は project の init-repo テンプレート）:
  1. 権限規則の書式（allowed-tools に Write()/NotebookEdit()/MultiEdit()/Glob() のパス規則を使っていないか）
  2. init-repo テンプレートの deny の Bash 規則と、各スキルが使うコマンドの衝突
     （allowed-tools と、スキルのフォルダの md（サブフォルダも）・references/ の本文。README.md と files/ は見ない）
  3. allowed-tools の書き込み許可パスが tmp 配下に収まっているか
  4. ${CLAUDE_PLUGIN_ROOT} 参照先のファイルが実在するか
  5. カタログの整合（スキル名・README の一覧・marketplace.json の source と登録漏れ）
  6. テンプレート（skills/<スキル名>/files/）の収録ファイルと、そのスキルの README の収録物表の一致
  7. .claude/rules/duplicated-files.md に載っている重複ファイルの組の内容が一致しているか（「意図的な差分」を書いた組は frontmatter を除いて比べる）
  8. 各スキル（plugins/ 配下と .claude/skills/）の argument-hint が .claude/rules/argument-hint.md の書き方に沿っているか
  9. 版（version）の書き方。全プラグインの plugin.json に同じ版があり、marketplace.json には書いていないか。
     --base を渡したときは、基準から plugins/ が変わっているのに版が上がっていないものも NG にする（main へのリリースの PR 用）
 10. SKILL.md（plugins/ 配下と .claude/skills/）と規約（.claude/rules/ と、配る skills/*/files/.claude/rules/）の本文が、
     frontmatter を除いて DOC_LIMIT 文字以内か（docs/policies/p09-readable-ai-docs.md）。
     比べる ref（--base、無ければ origin/develop）でも超えていたものは、前からの超過として分けて出す
 11. このリポジトリと init-repo テンプレートの settings.json の deny が、Bash(git ...)・Bash(gh ...) の組の PowerShell(...) と
     削除の別名を持つか（Bash(...) の規則は PowerShell のツールには効かない）。2 つの settings.json の deny が食い違わないか。
     harness-principles.md の「土台の仕組み」が例に挙げるコマンドが、テンプレートの deny に残っているか
 12. 各スキル（plugins/ 配下と .claude/skills/）の allowed-tools に、書き込み・実行のオプション（--output など）も
     確認なしで通す前方一致の Bash 規則が無いか（docs/policies/p01-operation-boundary.md の「確認なしで任せる操作」）
 13. 参照ファイル（スキルのフォルダの md と plugins/<p>/references/）に ${CLAUDE_PLUGIN_ROOT} が無いか
     （置き換わるのは SKILL.md の中だけのため。WARN）
 14. AskUserQuestion を使うスキル（SKILL.md・スキルのフォルダの md・SKILL.md が名前で指す references/ の md のどれかに書かれている）の
     SKILL.md が、参照ファイルの表で ask-no-answer.md を指しているか。指す先がプラグインの references/ に無いときも NG
     （回答が無いまま返ったとき、人の判断が要る問いを進めないため。docs/policies/p13-ask-only-for-judgment.md）

使い方: python .claude/skills/marketplace-update/scripts/check.py [--repo <リポジトリのルート>] [--base <比べる ref>]
終了コード: NG が 1 件でもあれば 1、それ以外は 0（WARN は 0 のまま）
"""
import glob
import json
import os
import re
import subprocess
import sys

results = []


def add(level, category, message):
    results.append((level, category, message))


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def frontmatter(text):
    if not text.startswith("---"):
        return {}
    end = text.find("---", 3)
    if end < 0:
        return {}
    data = {}
    for line in text[3:end].splitlines():
        if ":" in line and not line.startswith(" "):
            k, v = line.split(":", 1)
            data[k.strip()] = v.strip()
    return data


def split_rules(value):
    """allowed-tools の値を、括弧の中のカンマで割らないように分解する。"""
    rules, depth, buf = [], 0, ""
    for ch in value:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            rules.append(buf.strip())
            buf = ""
        else:
            buf += ch
    if buf.strip():
        rules.append(buf.strip())
    return rules


def deny_prefixes(settings_path):
    """テンプレートの deny の Bash ルールを、(ルール, 照合用の正規表現) の組で返す。"""
    deny = json.loads(read(settings_path))["permissions"]["deny"]
    prefixes = []
    for rule in deny:
        m = re.match(r"^Bash\((.+)\)$", rule)
        if not m:
            continue
        pattern = re.sub(r":\*$", " *", m.group(1))
        # * はどの位置でも任意の文字列に当たる。末尾の「 *」だけが * のときは、引数なしのコマンドにも当たる
        regex = "^" + re.escape(pattern).replace(r"\*", ".*") + "$"
        if pattern.endswith(" *") and pattern.count("*") == 1:
            regex = "^" + re.escape(pattern[:-2]) + "( .*)?$"
        prefixes.append((pattern, re.compile(regex)))
    return prefixes


def deny_hit(cmd, prefixes):
    """コマンドが当たる deny のルールを返す。当たらなければ None。"""
    for pattern, regex in prefixes:
        if regex.match(cmd):
            return pattern
    return None


def main():
    repo = os.getcwd()
    if "--repo" in sys.argv:
        repo = sys.argv[sys.argv.index("--repo") + 1]
    plugins_dir = os.path.join(repo, "plugins")
    settings = os.path.join(plugins_dir, "project", "skills", "init-repo", "files",
                            ".claude", "settings.json")

    prefixes = deny_prefixes(settings)
    for plugin_name in sorted(os.listdir(plugins_dir)):
        plugin = os.path.join(plugins_dir, plugin_name)
        if os.path.isdir(os.path.join(plugin, "skills")):
            check_plugin(repo, plugin_name, plugin, prefixes)

    market = json.loads(read(os.path.join(repo, ".claude-plugin", "marketplace.json")))
    for entry in market.get("plugins", []):
        src = os.path.join(repo, entry["source"].lstrip("./"))
        if not os.path.isdir(src):
            add("NG", "catalog", "marketplace.json の source %s が存在しない" % entry["source"])
    sources = {os.path.normpath(entry["source"].lstrip("./")) for entry in market.get("plugins", [])}
    for plugin_name in sorted(os.listdir(plugins_dir)):
        # .DS_Store などのファイルや隠しディレクトリはプラグインではない
        if plugin_name.startswith(".") or not os.path.isdir(os.path.join(plugins_dir, plugin_name)):
            continue
        if os.path.normpath(os.path.join("plugins", plugin_name)) not in sources:
            add("NG", "catalog", "plugins/%s が marketplace.json に登録されていない" % plugin_name)

    check_duplicated_files(repo)
    check_argument_hints(repo)
    check_deny_sync(repo)
    check_allowed_prefixes(repo)
    check_ask_no_answer(repo)
    base = sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv else None
    check_doc_lengths(repo, base)
    check_versions(repo, market, base)

    order = {"NG": 0, "WARN": 1}
    for level, category, message in sorted(results, key=lambda r: (order[r[0]], r[1])):
        print("[%s] %s: %s" % (level, category, message))
    ng = sum(1 for r in results if r[0] == "NG")
    warn = len(results) - ng
    print("---")
    print("NG: %d / WARN: %d" % (ng, warn))
    return 1 if ng else 0


def instruction_files(plugin, skills_dir, skill_names):
    """スキルが手順として読む md を返す。

    各スキルのフォルダの md（README.md と、導入先へコピーする files/ は除く）と、プラグインの references/ の md。
    """
    paths = []
    for name in skill_names:
        for root, dirs, files in os.walk(os.path.join(skills_dir, name)):
            dirs[:] = sorted(d for d in dirs if not (root == os.path.join(skills_dir, name) and d == "files"))
            for f in sorted(files):
                if f.endswith(".md") and f != "README.md":
                    paths.append(os.path.join(root, f))
    paths += sorted(glob.glob(os.path.join(plugin, "references", "*.md")))
    return paths


def check_plugin(repo, plugin_name, plugin, prefixes):
    """1〜5 のうちプラグイン単位のチェック。"""
    skills_dir = os.path.join(plugin, "skills")
    skill_names = sorted(
        d for d in os.listdir(skills_dir)
        if os.path.isfile(os.path.join(skills_dir, d, "SKILL.md"))
    )

    # 1・2・3: 各スキルの allowed-tools と本文を検査する
    for name in skill_names:
        path = os.path.join(skills_dir, name, "SKILL.md")
        text = read(path)
        fm = frontmatter(text)
        if fm.get("name") != name:
            add("NG", "catalog",
                "%s:%s: frontmatter の name (%s) がディレクトリ名と違う"
                % (plugin_name, name, fm.get("name")))
        for rule in split_rules(fm.get("allowed-tools", "")):
            m = re.match(r"^(Write|NotebookEdit|MultiEdit|Glob)\((.+)\)$", rule)
            if m:
                alt = "Read" if m.group(1) == "Glob" else "Edit"
                add("NG", "rule-form",
                    "%s: %s は権限判定に使われない。%s(%s) に直す"
                    % (name, rule, alt, m.group(2)))
            m = re.match(r"^Bash\((.+)\)$", rule)
            if m:
                cmd = re.sub(r"(:\*| \*)$", "", m.group(1)).strip()
                # 許可の範囲に入るコマンド（引数なし・引数あり）が deny に当たるかを見る
                pre = deny_hit(cmd, prefixes) or deny_hit(cmd + " x", prefixes)
                if pre:
                    add("NG", "deny-conflict",
                        "%s: allowed-tools の Bash(%s) はテンプレートの deny (%s) に一致する"
                        % (name, m.group(1), pre))
            m = re.match(r"^Edit\((.+)\)$", rule)
            if m and not m.group(1).startswith(("tmp/", "tmp.md")):
                add("WARN", "output-path",
                    "%s: 書き込み許可 %s が tmp 配下ではない。出力先を固定できているか確認する"
                    % (name, rule))

    # 本文で実行を指示している gh / git と削除のコマンドを拾う（人が手で実行する例も含むため WARN）
    # 手順の細部は参照ファイルへ移すため（P9）、SKILL.md だけでなく、スキルが読む md も見る
    # 行頭が「! 」の行は、人がプロンプトに打つコマンドのため拾わない（下の正規表現が一致しない）
    for path in instruction_files(plugin, skills_dir, skill_names):
        for num, line in enumerate(read(path).splitlines(), 1):
            stripped = line.strip().lstrip("$ ").strip("`")
            m = re.match(r"^((gh|git) [a-z][a-z-]*|(rm|rmdir|unlink|find)\b)", stripped)
            if not m:
                continue
            pre = deny_hit(stripped, prefixes)
            if pre:
                add("WARN", "deny-conflict",
                    "%s:%d 本文の `%s` はテンプレートの deny (%s) に一致する。"
                    "Claude に実行させるのか、人が実行する例示なのかを確認する"
                    % (os.path.relpath(path, repo).replace(os.sep, "/"), num, stripped, pre))

    # 13: 場所の変数は SKILL.md の中でしか置き換わらない。参照ファイルに書くと、コマンドが空の場所で動く（WARN）
    for path in instruction_files(plugin, skills_dir, skill_names):
        if os.path.basename(path) != "SKILL.md" and "${CLAUDE_PLUGIN_ROOT}" in read(path):
            add("WARN", "plugin-root-in-reference",
                "%s: 参照ファイルに ${CLAUDE_PLUGIN_ROOT} がある。置き換わるのは SKILL.md の中だけのため、"
                "SKILL.md の表にあるパスを指すか、<プラグインの場所> と書いて定義を添える"
                % os.path.relpath(path, repo).replace(os.sep, "/"))

    # 4: ${CLAUDE_PLUGIN_ROOT} の参照先が実在するか
    targets = []
    for root, dirs, files in os.walk(plugin):
        # テンプレート（skills/<スキル名>/files/）は導入先へコピーするもので、プラグインの参照は含まない
        parts = os.path.relpath(root, plugin).split(os.sep)
        if len(parts) >= 3 and parts[0] == "skills" and parts[2] == "files":
            continue
        for f in files:
            if f.endswith((".md", ".js", ".py", ".sh")):
                targets.append(os.path.join(root, f))
    for path in targets:
        for ref in set(re.findall(r"\$\{CLAUDE_PLUGIN_ROOT\}/([A-Za-z0-9_./-]+)", read(path))):
            if not os.path.exists(os.path.join(plugin, ref)):
                add("NG", "plugin-root-ref",
                    "%s: ${CLAUDE_PLUGIN_ROOT}/%s が存在しない"
                    % (os.path.relpath(path, repo).replace(os.sep, "/"), ref))

    # 5: プラグインの README のスキル一覧
    plugin_readme = read(os.path.join(plugin, "README.md"))
    listed = set(re.findall(r"/%s:([a-z0-9-]+)" % re.escape(plugin_name), plugin_readme))
    for name in skill_names:
        if name not in listed:
            add("NG", "catalog", "%s の README に /%s:%s の記載がない" % (plugin_name, plugin_name, name))
    for name in sorted(listed - set(skill_names)):
        add("NG", "catalog",
            "%s の README にある /%s:%s に対応するスキルが無い" % (plugin_name, plugin_name, name))

    # 6: テンプレートを持つスキルの収録ファイルと、そのスキルの README の収録物表
    for name in skill_names:
        template = os.path.join(skills_dir, name, "files")
        if not os.path.isdir(template):
            continue
        label = "%s:%s" % (plugin_name, name)
        readme_path = os.path.join(skills_dir, name, "README.md")
        if not os.path.isfile(readme_path):
            add("NG", "template-inventory", "%s は files/ を持つが README.md（収録物表）が無い" % label)
            continue
        documented = set(re.findall(r"`files/([^`]+)`", read(readme_path)))
        for root, dirs, files in os.walk(template):
            for f in files:
                rel = os.path.relpath(os.path.join(root, f), template).replace(os.sep, "/")
                if not any(rel == d or d.endswith("/") and rel.startswith(d) for d in documented):
                    add("WARN", "template-inventory",
                        "files/%s が %s の README の収録物表に無い" % (rel, label))
        for doc in sorted(documented):
            if not os.path.exists(os.path.join(template, doc)):
                add("NG", "template-inventory",
                    "%s の README にある files/%s が存在しない" % (label, doc))


def read_bytes_normalized(path):
    with open(path, "rb") as f:
        return f.read().replace(b"\r\n", b"\n")


def strip_frontmatter_bytes(data):
    """先頭の frontmatter（--- で囲んだ部分）と、その後ろの空行を除いた本文を返す。"""
    if data.startswith(b"---\n"):
        end = data.find(b"\n---\n", 3)
        if end != -1:
            return data[end + len(b"\n---\n"):].lstrip(b"\n")
    return data


def check_duplicated_files(repo):
    """7: 重複ファイルの組（.claude/rules/duplicated-files.md の表）の内容が一致しているか。"""
    rule_path = os.path.join(repo, ".claude", "rules", "duplicated-files.md")
    if not os.path.isfile(rule_path):
        return
    text = read(rule_path)
    # frontmatter の paths に無いファイルを編集してもルールが読み込まれないため、表と突き合わせる
    fm_end = text.find("---", 3) if text.startswith("---") else -1
    fm_paths = set(re.findall(r'^\s*-\s*"([^"]+)"', text[3:fm_end], re.M)) if fm_end > 0 else set()
    for line in text.splitlines():
        m = re.match(r"^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|", line)
        if not m:
            continue
        pair = [m.group(1), m.group(2)]
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        intended = cells[3] if len(cells) > 3 else ""
        missing = [p for p in pair if not os.path.isfile(os.path.join(repo, p))]
        for p in missing:
            add("NG", "duplicated-files", "組に載っている %s が存在しない" % p)
        for p in pair:
            if p not in fm_paths:
                add("NG", "duplicated-files",
                    "%s が duplicated-files.md の paths に無い（編集してもルールが読み込まれない）" % p)
        if missing:
            continue
        # 作業ツリーの改行コード（Windows の CRLF 変換）の違いは内容の差として扱わない
        a, b = (read_bytes_normalized(os.path.join(repo, p)) for p in pair)
        if intended in ("", "なし"):
            if a != b:
                add("WARN", "duplicated-files",
                    "%s と %s の内容が違う。片方の変更をもう片方に入れるか、"
                    "意図的な差分なら duplicated-files.md の表に書く" % (pair[0], pair[1]))
        # 「意図的な差分」を書いた組は frontmatter の違いだけを認め、本文がずれていないかを見る
        elif strip_frontmatter_bytes(a) != strip_frontmatter_bytes(b):
            add("WARN", "duplicated-files",
                "%s と %s の本文（frontmatter を除く）が違う。片方の変更をもう片方に入れる。"
                "本文の差分も意図的なら、duplicated-files.md の表に理由を書いたうえで残す" % (pair[0], pair[1]))


HINT_GROUP = re.compile(r"\[[^\[\]]*\]|<[^<>]*>")


def check_argument_hints(repo):
    """8: 入力ヒント（argument-hint）が任意・必須の区別と省略時の動きを示しているか。"""
    paths = glob.glob(os.path.join(repo, "plugins", "*", "skills", "*", "SKILL.md"))
    paths += glob.glob(os.path.join(repo, ".claude", "skills", "*", "SKILL.md"))
    for path in sorted(paths):
        rel = os.path.relpath(path, repo).replace(os.sep, "/")
        text = read(path)
        hint = frontmatter(text).get("argument-hint")
        if hint is None:
            if "$ARGUMENTS" in text:
                add("WARN", "argument-hint",
                    "%s: 本文で $ARGUMENTS を使うが argument-hint が無い。"
                    "引数を受け取るならヒントを書き、受け取らないなら $ARGUMENTS を消す" % rel)
            continue
        hint = hint.strip("\"'")
        groups = HINT_GROUP.findall(hint)
        if not groups or HINT_GROUP.sub("", hint).strip():
            add("NG", "argument-hint", "%s: 引数を [] か <> で囲んでいない部分がある（%s）" % (rel, hint))
            continue
        for group in groups:
            if group.startswith("["):
                if "（任意。省略時は" not in group:
                    add("NG", "argument-hint",
                        "%s: 任意の引数 %s に「（任意。省略時は〜）」が無い" % (rel, group))
            elif "任意" in group or "省略" in group:
                add("NG", "argument-hint",
                    "%s: 必須の引数 %s に「任意」「省略」がある。任意なら [] で書く" % (rel, group))


SETTINGS_FILES = (
    ".claude/settings.json",
    "plugins/project/skills/init-repo/files/.claude/settings.json",
)
PRINCIPLES_FILE = "plugins/aidd/references/harness-principles.md"
# 削除のコマンドは、PowerShell では別名が複数あり、規則が別名まで解決するかが分からないため、別名も並べる
POWERSHELL_DELETE = ("Remove-Item", "rm", "rmdir", "del", "rd", "ri", "erase")


def check_deny_sync(repo):
    """11: settings.json の deny の PowerShell の組と、2 つの settings.json・物差しとの同期。"""
    denies = {}
    for rel in SETTINGS_FILES:
        path = os.path.join(repo, rel)
        if not os.path.isfile(path):
            continue
        deny = json.loads(read(path)).get("permissions", {}).get("deny", [])
        denies[rel] = deny
        for rule in deny:
            m = re.match(r"^Bash\(((?:git|gh|bash|sh)\b.*)\)$", rule)
            if m and "PowerShell(%s)" % m.group(1) not in deny:
                add("NG", "deny-powershell",
                    "%s: %s に組になる PowerShell(%s) が無い。Bash(...) の規則は PowerShell のツールには効かない（P1）"
                    % (rel, rule, m.group(1)))
        for name in POWERSHELL_DELETE:
            if "PowerShell(%s *)" % name not in deny:
                add("NG", "deny-powershell", "%s: 削除の PowerShell(%s *) が deny に無い（P1）" % (rel, name))
    if len(denies) == len(SETTINGS_FILES):
        sets = [{r for r in d if r.startswith(("Bash(", "PowerShell("))} for d in denies.values()]
        for rel, only in zip(SETTINGS_FILES, (sets[0] - sets[1], sets[1] - sets[0])):
            if only:
                add("WARN", "deny-sync",
                    "%s にだけある deny: %s。もう片方の settings.json にも入れるか、違いが意図したものか確かめる"
                    % (rel, "、".join(sorted(only)[:5]) + ("…" if len(only) > 5 else "")))
    principles = os.path.join(repo, PRINCIPLES_FILE)
    template = denies.get(SETTINGS_FILES[1])
    if os.path.isfile(principles) and template is not None:
        found = False
        for line in read(principles).splitlines():
            if line.startswith("| コミット・push・削除・権限の変更・深刻な外部操作を止める"):
                found = True
                for ex in re.findall(r"`([a-z][a-z -]*[a-z])`", line):
                    if not any(re.match(r"^Bash\(%s[ *)]" % re.escape(ex), r) for r in template):
                        add("WARN", "deny-sync",
                            "%s の例 `%s` に当たる deny が、テンプレートの settings.json に無い。物差しを直すか、deny を戻す"
                            % (PRINCIPLES_FILE, ex))
        if not found:
            add("WARN", "deny-sync",
                "%s に「コミット・push・削除・権限の変更・深刻な外部操作を止める」で始まる表の行が無い。"
                "行頭の文言を直したときは、check.py の文言も直す。物差しと deny の食い違いを確かめられていない"
                % PRINCIPLES_FILE)


# 書き込み・実行のオプション（git diff・git log・git show の --output、git grep の -O、gh api の -X、
# git apply の --apply など）を持つコマンド。
# 許可の規則はオプションを見ずに前方一致で当たるため、後ろにどんな引数があっても前方一致の許可には入れない（P1）
WRITE_OPTION_COMMANDS = ("git diff", "git log", "git show", "git grep", "git apply", "gh api")
# 引数の無い前方一致だけが書き込み（ブランチの作成・改名）も通すコマンド。--list などに絞れば読み取りだけになる。
# git・gh だけの前方一致は、すべてのサブコマンドを通す
BARE_PREFIX_COMMANDS = ("git branch", "git", "gh")
# git のサブコマンドの前に置ける、値を取るオプション（git -C <場所> log のように、サブコマンドを後ろへずらす）
GIT_OPTIONS_WITH_VALUE = ("-C", "-c", "--git-dir", "--work-tree", "--namespace")


def command_head(head):
    """許可の頭のコマンドから、git の前置きのオプションを除く（git -C . log → git log）。"""
    words = head.split()
    if words[:1] == ["git"]:
        i = 1
        while i < len(words) and words[i].startswith("-"):
            i += 2 if words[i] in GIT_OPTIONS_WITH_VALUE else 1
        words = ["git"] + words[i:]
    return " ".join(words)


def check_allowed_prefixes(repo):
    """12: allowed-tools に、書き込み・実行のオプションも確認なしで通す前方一致の Bash 規則が無いか。"""
    paths = glob.glob(os.path.join(repo, "plugins", "*", "skills", "*", "SKILL.md"))
    paths += glob.glob(os.path.join(repo, ".claude", "skills", "*", "SKILL.md"))
    for path in sorted(paths):
        rel = os.path.relpath(path, repo).replace(os.sep, "/")
        for rule in split_rules(frontmatter(read(path)).get("allowed-tools", "")):
            m = re.match(r"^Bash\((.+)\)$", rule)
            if not m or "*" not in m.group(1):
                continue
            # 最初のワイルドカードより前が、許可が必ず当たるコマンドの頭
            head = command_head(re.sub(r"(:\*| \*|\*).*$", "", m.group(1)).strip())
            if head in BARE_PREFIX_COMMANDS or any(
                    head == c or head.startswith(c + " ") for c in WRITE_OPTION_COMMANDS):
                add("NG", "allowed-prefix",
                    "%s: allowed-tools の Bash(%s) は、書き込み・実行のオプションも確認なしで通す。"
                    "外すか、完全一致で書く（P1）" % (rel, m.group(1)))


# 人が読み切れる本文の長さの上限（P9）。変えるときは P9 の「変えたいとき」の場所もそろえる
DOC_LIMIT = 5000


def body_of(text):
    """frontmatter を除いた本文を返す。"""
    if text.startswith("---\n"):
        end = text.find("\n---\n", 3)
        if end >= 0:
            return text[end + 5:]
    return text


def check_doc_lengths(repo, base):
    """10: SKILL.md と規約の本文が、frontmatter を除いて DOC_LIMIT 文字以内か。

    前から超えている文書は縮めるかを利用者に聞き、今回の変更で超えた文書は細部を分ける（P9）。
    扱いが違うため、比べる ref でも超えていたかで文言を分ける。
    """
    paths = glob.glob(os.path.join(repo, "plugins", "*", "skills", "*", "SKILL.md"))
    paths += glob.glob(os.path.join(repo, ".claude", "skills", "*", "SKILL.md"))
    paths += glob.glob(os.path.join(repo, ".claude", "rules", "*.md"))
    paths += glob.glob(os.path.join(repo, "plugins", "*", "skills", "*", "files", ".claude", "rules", "*.md"))
    # 普段の PR は develop へ向けるため、--base が無ければ origin/develop と比べる
    ref = base or "origin/develop"
    if git(repo, "rev-parse", "--verify", "--quiet", ref).returncode != 0:
        ref = None
    for path in sorted(paths):
        rel = os.path.relpath(path, repo).replace(os.sep, "/")
        length = len(body_of(read(path)))
        if length <= DOC_LIMIT:
            continue
        if ref is None:
            add("WARN", "doc-length",
                "%s: 本文が %d 文字で、上限の %d 文字を超える。扱いは .claude/skills/marketplace-update/ng-warn.md の doc-length を見る（P9）"
                % (rel, length, DOC_LIMIT))
            continue
        shown = git(repo, "show", "%s:%s" % (ref, rel))
        before = len(body_of(shown.stdout)) if shown.returncode == 0 else 0
        if before > DOC_LIMIT:
            add("WARN", "doc-length",
                "%s: 本文が %d 文字で、上限の %d 文字を超える（%s でも %d 文字で超えていた）。"
                "縮めるかを利用者に聞き、縮めるならほかの変更と分ける（P9）"
                % (rel, length, DOC_LIMIT, ref, before))
        else:
            add("WARN", "doc-length",
                "%s: 本文が %d 文字で、上限の %d 文字を超える。今回の変更で超えたため、細部を別ファイルに分ける（P9）"
                % (rel, length, DOC_LIMIT))


ASK_NO_ANSWER = "ask-no-answer.md"


def skill_instruction_texts(skill_dir, plugin, skill_text):
    """スキルが手順として読む md の本文を返す。

    スキルのフォルダの md（README.md と、導入先へコピーする files/ は除く）と、
    SKILL.md が名前で指す、プラグインの references/ の md。
    """
    texts = []
    for root, dirs, files in os.walk(skill_dir):
        if root == skill_dir:
            dirs[:] = [d for d in dirs if d != "files"]
        for f in sorted(files):
            if f.endswith(".md") and f != "README.md":
                texts.append(read(os.path.join(root, f)))
    for ref in sorted(glob.glob(os.path.join(plugin, "references", "*.md"))):
        name = os.path.basename(ref)
        if name != ASK_NO_ANSWER and name in skill_text:
            texts.append(read(ref))
    return texts


def points_to_ask_no_answer(skill_text):
    """SKILL.md に、ask-no-answer.md を指す表の行があるか。文中に名前があるだけでは、表の行とみなさない。

    表の行は、参照ファイルの表の行（`|` で始まり、`|` で終わる行）の形で見る。
    """
    return re.search(r"^\|[^\n]*%s[^\n]*\|[ \t]*$" % re.escape(ASK_NO_ANSWER), skill_text, re.M) is not None


def check_ask_no_answer(repo):
    """14: AskUserQuestion を使うスキルが、ask-no-answer.md を参照ファイルの表で指しているか。

    回答が無いまま返ったとき、人の判断が要る問いを進めないため（docs/policies/p13-ask-only-for-judgment.md）。
    使うかは、SKILL.md・スキルのフォルダの md・SKILL.md が名前で指す references/ の md の本文で見る。
    """
    for skill_md in sorted(glob.glob(os.path.join(repo, "plugins", "*", "skills", "*", "SKILL.md"))):
        skill_dir = os.path.dirname(skill_md)
        plugin = os.path.dirname(os.path.dirname(skill_dir))
        rel = os.path.relpath(skill_md, repo).replace(os.sep, "/")
        text = read(skill_md)
        if not any("AskUserQuestion" in t for t in skill_instruction_texts(skill_dir, plugin, text)):
            continue
        if not points_to_ask_no_answer(text):
            add("NG", "ask-no-answer",
                "%s: AskUserQuestion を使うが、参照ファイルの表で %s を指していない（P13）" % (rel, ASK_NO_ANSWER))
        elif not os.path.isfile(os.path.join(plugin, "references", ASK_NO_ANSWER)):
            add("NG", "ask-no-answer",
                "%s: %s を指しているが、プラグインの references/ に無い（P13）" % (rel, ASK_NO_ANSWER))


SEMVER = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


def git(repo, *args):
    return subprocess.run(["git", "-C", repo] + list(args), capture_output=True, text=True, encoding="utf-8")


def check_versions(repo, market, base):
    """9: 版はリリースの単位。全プラグインで 1 つの版を使い、plugin.json だけに書く（手順は docs/release.md）。"""
    for entry in market.get("plugins", []):
        if "version" in entry:
            add("NG", "version",
                "marketplace.json の %s に version がある。版は plugin.json だけに書く" % entry["name"])
    versions = {}
    for path in sorted(glob.glob(os.path.join(repo, "plugins", "*", ".claude-plugin", "plugin.json"))):
        rel = os.path.relpath(path, repo).replace(os.sep, "/")
        version = json.loads(read(path)).get("version")
        if not isinstance(version, str) or not SEMVER.match(version):
            add("NG", "version", "%s の version が X.Y.Z の形ではない（%s）" % (rel, version))
            continue
        versions[rel] = version
    if len(set(versions.values())) > 1:
        add("NG", "version", "plugin.json の version がそろっていない（%s）"
            % "、".join("%s: %s" % kv for kv in versions.items()))
    if base is None or len(set(versions.values())) != 1:
        return

    changed = git(repo, "diff", "--name-only", "%s...HEAD" % base, "--", "plugins/")
    if changed.returncode != 0:
        add("NG", "version", "基準 %s と比べられない（%s）" % (base, changed.stderr.strip()))
        return
    if not changed.stdout.strip():
        return
    # 基準に版が無いとき（版を入れる前のコミット）は 0.0.0 として比べる
    base_versions = []
    for rel in versions:
        shown = git(repo, "show", "%s:%s" % (base, rel))
        if shown.returncode == 0:
            version = json.loads(shown.stdout).get("version")
            m = SEMVER.match(version) if isinstance(version, str) else None
            if m:
                base_versions.append(tuple(int(n) for n in m.groups()))
    before = max(base_versions, default=(0, 0, 0))
    now = tuple(int(n) for n in SEMVER.match(next(iter(versions.values()))).groups())
    if now <= before:
        add("NG", "version",
            "%s から plugins/ が変わっているのに、version が上がっていない（%s → %s）"
            % (base, ".".join(map(str, before)), ".".join(map(str, now))))


if __name__ == "__main__":
    sys.exit(main())
