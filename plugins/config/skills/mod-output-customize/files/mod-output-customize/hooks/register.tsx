import { atom, memberOf, read, update } from 'claude-code'
import type { CoreEngineInterface, Register, ToolCallInput } from 'claude-code'

import { hasEmphasis, parse } from './emphasis'
import type { Block, Span, Tone } from './emphasis'
import { isReadOnlyCommand, isReadOnlyMcpTool, isReadOnlyTool } from './readonly'
import { nextClaudeRequest, splitSection } from './sections'
import { calledSkillName, parseInstalls, skillLink, typedSkillName } from './skill-link'
import type { Install, SkillLink } from './skill-link'

/** 強調に使う色。テーマのキーか生の色名 */
const EMPHASIS_COLOR = 'red'

/** 行頭の印ごとの見た目 */
const TONE_STYLES: Record<Tone, { color: string; bold: boolean }> = {
  conclusion: { color: EMPHASIS_COLOR, bold: true },
  caution: { color: EMPHASIS_COLOR, bold: false },
}

/** Markdown 要素が一度に描ける文字数の上限（MarkdownProps.text） */
const MARKDOWN_MAX_LENGTH = 10000

/** 技術的な仕様（{{仕様}}）の色。赤の強調と `コード` の色（permission）から見分けられる緑 */
const SPEC_COLOR = '#22c55e'

/** 文中の `コード` の色。engine が応答を描くときと同じテーマのキー */
const CODE_COLOR = 'permission'

/** スキルの SKILL.md へのリンクの色。文中の `コード` の色（permission）から見分けられる青 */
const LINK_COLOR = '#3b82f6'

/** 応答のカスタマイズの on/off を次のセッションへ持ち越すための $.store のキー */
const CUSTOMIZED_STORE_KEY = 'isCustomized'

/** 閉じたトグルにする節の見出し */
const DETAIL_TITLE = '詳細'

/** 端末の幅が分からないときに、詳細の前後の線の長さを決めるための幅 */
const FALLBACK_COLUMNS = 80

/** チャットモード中に、画面下のモード表示へ足す文字 */
const CHAT_MODE_LABEL = 'チャット'

/**
 * チャットモード（読み取り専用）か。セッションをまたいで持ち越さない
 * （気づかないまま次のセッションや -p の実行で書き込みが拒否されないように）
 */
const isChatMode = atom({ plugin: 'mod-output-customize', key: 'isChatMode' } as const, false)

/** 応答を mod の形式（簡潔版・概要の見出しと色分けの記法）で書かせるか */
const isCustomized = atom({ plugin: 'mod-output-customize', key: 'isCustomized' } as const, true)

/** 保存した on/off を $.state に読み込んだか。/clear・/resume・/branch で $.state が既定値に戻ると false に戻る */
const hasLoadedToggles = atom({ plugin: 'mod-output-customize', key: 'hasLoadedToggles' } as const, false)

/**
 * 最新の応答の次アクションにあった、Claude ができる作業の依頼文。無ければ空文字。
 * エンジン自身の入力欄の候補が後から来たときに、この文に差し替えるために持っておく
 */
const nextSuggestion = atom({ plugin: 'mod-output-customize', key: 'nextSuggestion' } as const, '')

/** 応答の行ごとの、詳細の節を開いているか */
const isDetailOpen = atom({ plugin: 'mod-output-customize', key: 'isDetailOpen' } as const, false)

/**
 * ボタン 1 つ分。サイドバーか入力欄の上に出し、クリックでだけ押す
 * 数字キー（hotkey）を割り当てると、空の入力欄で数字を打っただけで on/off が切り替わってしまうため、割り当てない
 */
type Toggle = {
  key: string
  label: string
  onColor: string
}

/** ボタン 1 つ分の今の状態と、押したときに on/off を入れ替える処理 */
type ToggleState = {
  toggle: Toggle
  isOn: boolean
  onPress: () => Promise<void>
}

/** ボタンを並べるサイドバー（Pane）の id。コマンドで開き直すときも同じ id を使う */
const PANE_ID = 'output-customize'

/** サイドバーの題。ほかの mod のサイドバーと並んだときのタブに出る */
const PANE_TITLE = '出力の設定'

/** サイドバーの幅（本文の桁数）。いちばん長い「チャットモード OFF」が 1 行に収まる幅 */
const PANE_COLUMNS = 22

/** 閉じたサイドバーを開き直すコマンドの名前 */
const PANE_COMMAND = 'output-customize'

/** チャットモードを切り替えるボタン */
const CHAT_MODE_TOGGLE: Toggle = {
  key: 'toggle-chat-mode',
  label: 'チャットモード',
  onColor: 'warning',
}

/** 応答のカスタマイズを切り替えるボタン */
const CUSTOMIZED_TOGGLE: Toggle = {
  key: 'toggle-customized',
  label: '応答カスタム',
  onColor: EMPHASIS_COLOR,
}

/** チャットモードで、読み取り用でないツール（ファイルの編集・PowerShell など）を止めたとき、モデルに返す理由 */
const TOOL_DENY_REASON = [
  'チャットモード（読み取り専用）のため、このツールは使えません。',
  '使えるのは Read・Glob・Grep・WebFetch・WebSearch などの読み取り用のツールだけです。',
  '変更内容は提案にとどめ、変更が必要ならユーザーにチャットモードを OFF にしてもらってください。',
].join('')

/** チャットモードの判定が失敗したとき、読み取り用でないツールを止める理由 */
const CHECK_FAILED_DENY_REASON =
  'チャットモードかどうかを確かめられなかったため、安全のためこのツールを止めました。もう一度試してください。'

/** チャットモードで Bash のコマンドを止めたとき、モデルに返す理由 */
const BASH_DENY_REASON = [
  'チャットモード（読み取り専用）のため、このコマンドは実行できません。',
  '使えるのは ls・cat・head・tail・grep・rg・find・wc・git status/log/diff/show・gh pr view/list/diff・gh issue view/list・gh api（GET）などの読み取り用コマンドだけで、',
  'ファイルへの書き出し（> や >>）、$(...)、sed・awk・xargs などは使えません。ファイルの中身は Read ツールで読んでください。',
].join('')

/** チャットモードで MCP ツールを止めたとき、モデルに返す理由 */
const MCP_DENY_REASON = [
  'チャットモード（読み取り専用）のため、この MCP ツールは実行できません。',
  '名前に search・get・list・read・fetch・query などの読み取りの語を含み、create・update・send などの書き込みの語を含まないツールだけが使えます。',
].join('')

/**
 * 前のセッションで保存した、応答のカスタマイズの on/off を $.state に読み込む
 * @param $ - フックが受け取った engine のインターフェース
 */
async function loadSavedToggles($: Pick<CoreEngineInterface, 'state' | 'store'>): Promise<void> {
  const savedCustomized = await $.store.get(CUSTOMIZED_STORE_KEY)
  await update($, isCustomized, () => savedCustomized !== false)
  await update($, hasLoadedToggles, () => true)
}

/**
 * 応答のカスタマイズの on/off を読む。$.state が既定値に戻った後（/clear・/resume・/branch）は、保存した値を読む
 * （戻った後に読み直せる classic.SessionStart は、管理設定のある環境ではユーザーの mod で動かないため）。
 * 描く間は $.state に書けないので、ここでは読むだけにし、$.state への読み込みはボタンを押したときに行う
 * @param $ - フックが受け取った engine のインターフェース
 * @returns 応答を mod の形式で書かせるか
 */
async function readCustomized($: Pick<CoreEngineInterface, 'state' | 'store'>): Promise<boolean> {
  if (await read($, hasLoadedToggles)) {
    return read($, isCustomized)
  }
  return (await $.store.get(CUSTOMIZED_STORE_KEY)) !== false
}

/**
 * on/off のボタンの今の状態と、押したときの処理を読む。サイドバーと入力欄の上の帯で同じものを使う
 * @param $ - フックが受け取った engine のインターフェース
 * @returns チャットモード・応答カスタムの順の状態
 */
async function readToggleStates($: Pick<CoreEngineInterface, 'state' | 'store'>): Promise<ToggleState[]> {
  const [chatMode, customized] = await Promise.all([read($, isChatMode), readCustomized($)])

  return [
    {
      toggle: CHAT_MODE_TOGGLE,
      isOn: chatMode,
      onPress: async () => {
        await update($, isChatMode, isOnNow => !isOnNow)
      },
    },
    {
      toggle: CUSTOMIZED_TOGGLE,
      isOn: customized,
      onPress: async () => {
        // $.state が既定値に戻った後は保存した値を描いているため、先に読み込んでから切り替える
        await loadSavedToggles($)
        const value = await update($, isCustomized, isOnNow => !isOnNow)
        await $.store.set(CUSTOMIZED_STORE_KEY, value)
      },
    },
  ]
}

/** スキルの SKILL.md へのリンクを探すための、入れたプラグインの記録と、探した結果 */
type LinkLookup = {
  /** 入れたプラグインの版と置き場所。null は、まだ読めていない */
  installs: Record<string, Install> | null
  /** スキルの名前ごとに探した結果。手元に SKILL.md が無いもの（workflow など）は null */
  found: Map<string, SkillLink | null>
}

/**
 * 入れたプラグインの記録（~/.claude/plugins/installed_plugins.json）から、aidd・config・project の版と置き場所を読む
 * @param $ - フックが受け取った engine のインターフェース
 * @returns プラグイン名から版と置き場所への対応。記録を読めなければ null（次にスキルを実行したときに読み直す）
 */
async function readInstalls($: Pick<CoreEngineInterface, 'env' | 'fs' | 'session'>): Promise<Record<string, Install> | null> {
  try {
    const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
    if (home === undefined) {
      return null
    }
    return parseInstalls(await $.fs.read(`${home}/.claude/plugins/installed_plugins.json`), await $.session.cwd())
  } catch {
    return null
  }
}

/**
 * スキルの SKILL.md へのリンクを探す。手元の SKILL.md があるスキルだけに出し、同じスキルは探し直さない
 * @param $ - フックが受け取った engine のインターフェース
 * @param lookup - 入れたプラグインの記録と、探した結果
 * @param name - スキルの名前（aidd:commit）
 * @returns リンク。このマーケットプレイスのスキルでないか、SKILL.md が無ければ null
 */
async function lookUpSkillLink(
  $: Pick<CoreEngineInterface, 'env' | 'fs' | 'session'>,
  lookup: LinkLookup,
  name: string | undefined,
): Promise<SkillLink | null> {
  if (name === undefined) {
    return null
  }
  const known = lookup.found.get(name)
  if (known !== undefined) {
    return known
  }
  if (lookup.installs === null) {
    lookup.installs = await readInstalls($)
  }
  const link = skillLink(name, lookup.installs ?? {})
  const found = link !== null && (await $.fs.exists(link.file).catch(() => false)) ? link : null
  // 記録を読めなかったときは、次に読めたときに探し直す
  if (lookup.installs !== null) {
    lookup.found.set(name, found)
  }
  return found
}

/**
 * 詳細の節のボタンをクリックできるか。会話の中のボタンはキーボードで押せないので、できないときは畳まない
 * @param $ - フックが受け取った engine のインターフェース
 * @param surface - 描く先
 * @param isFullscreen - 全画面表示か。分からなければ undefined
 * @returns 全画面でない端末と、マウスかクリックを無効にした端末では false
 */
async function canClickDetail(
  $: Pick<CoreEngineInterface, 'env'>,
  surface: string,
  isFullscreen: boolean | undefined,
): Promise<boolean> {
  if (surface !== 'terminal') {
    return true
  }
  if (isFullscreen === false) {
    return false
  }
  const disabled = await Promise.all([
    $.env.get('CLAUDE_CODE_DISABLE_MOUSE'),
    $.env.get('CLAUDE_CODE_DISABLE_MOUSE_CLICKS'),
  ])

  return !disabled.some(value => value !== undefined && !['', '0', 'false'].includes(value.toLowerCase()))
}

/**
 * ボタンのサイドバーを開き、入力欄の上の帯を描き直す（サイドバーに置けたら帯を消すため）
 * @param $ - フックが受け取った engine のインターフェース
 */
async function openPane($: Pick<CoreEngineInterface, 'ui'>): Promise<void> {
  await $.ui.open({ id: PANE_ID, title: PANE_TITLE, columns: PANE_COLUMNS })
  $.ui.invalidate('ui.render')
}

/**
 * ボタンのサイドバーが今描かれているか。調べられなければ描かれていないとみなし、帯にボタンを出す
 * @param $ - フックが受け取った engine のインターフェース
 * @returns 描かれていれば true
 */
async function isPanePlaced($: Pick<CoreEngineInterface, 'ui'>): Promise<boolean> {
  try {
    const panes = await $.ui.panes()
    return panes.some(pane => pane.id === PANE_ID && pane.isPlaced)
  } catch {
    return false
  }
}

/**
 * モデルに応答の形式と記法を教える文。プロンプトごとに、ユーザーには見えない文脈として添える。
 * 「# 応答の言葉づかい」と簡潔版の読み手は、yomiyasu v3.4.1 の SKILL.md と references/audience.md を元にした
 * （https://github.com/nanaism/yomiyasu/tree/v3.4.1/skills/yomiyasu）。次に差を取るときは、この版と比べる
 */
const GUIDE_TEXT = [
  '# 応答の形式',
  '説明・調査結果・作業報告など内容のある応答は、次の見出しをこの順で置いて書く。要点だけを書き、節の間で同じ内容を繰り返さない。',
  '1. `### 簡潔版`: 100〜150 文字。読み手は専門知識のない大人。専門用語やコードの名前は、同じ範囲を指すふだんの語に言い換え、何が起きたか・何をしたか・どうなったかを書く。子ども向けの語尾（〜だよ）や励ましの決まり文句（大丈夫！）は使わない',
  '2. `### 概要`: 読み手は開発者。箇条書きで最大 5 項目、1 項目は 1 文にし、結論と判断に要ることだけを書く。ファイル名・コードの名前・用語は言い換えずにそのまま使う。レポートを書き出したときは、そのリンクかパスもここに書く',
  '3. `### 詳細`: 概要に入らない説明（ファイル・コード・設計判断の具体的な中身）があるときだけ置く。読み手がクリックするまで閉じて表示するため、判断に要ること・❌ の行・レポートのリンクやパスはここに入れない。中を区切る見出しは `####` にする（`###` 以上の見出しで詳細が終わるため）',
  '4. `### 変えた設定`: 利用者の環境で効く設定（`settings.json`・権限・フック・環境変数・入れたスキル・mod・`CLAUDE.md`・`.claude/rules/`・MCP など）を変えたときだけ置く。変えたファイル・何をどう変えたか・効く範囲・いつ効くか・反映に要る操作・止め方と戻し方を、1 項目 1 行の箇条書きで書く。あとで効いているかを確かめられるようにするため。プラグインやスキルの元のファイルを編集するだけのときは置かない',
  '5. `### まとめ`: 専門用語やコードの名前を使わない 1〜2 文。概要を踏まえて一番の要点に絞り、利用者から見て何がどうなるかの場面が浮かぶように書く。簡潔版の言い直しにしない',
  '6. `## 次アクション`: 必要なときだけ、応答の最後に置く。ユーザーがすること（コマンドの実行・判断・確認）や、続けて Claude ができる作業があるときに、誰が何をするかを 1 行ずつ、1〜3 項目の箇条書きで書く。各項目は「あなた：」か「Claude：」で始める。Claude の項目は、入力欄の候補にそのまま入り、利用者が Tab で取り込んで送るため、「〜して」の形で、かぎ括弧（「」・『』）や引用符で囲まずに書く。対象のファイル・Issue・PR の番号を含め、何をするかが 1 文で分かる依頼文にする。選んでもらう選択肢もここに置く。することが無ければ置かない。ほかの部分と同じ内容を繰り返さない',
  '`docs-sync`・`pr-review`・`harness-audit`・`code-audit` が `tmp/` にレポートを書き出した応答では、次アクションの最初の「Claude：」の項目を、まだ直していない指摘の件数（推奨アクションの数ではない）で次の文にする。1〜4 件なら「Claude：推奨アクションに対応して」、5 件以上なら「Claude：high/mediumは対応して。lowは重要度の高い項目は対応して」。この 2 つは依頼文の形の例外で、番号などを足さず、かぎ括弧やバッククォートも付けずに、そのまま書く。指摘が 0 件のときと、全部直し終えたときは、この依頼文を出さない。',
  '人に打ってもらうコマンドは、次アクションに限らず応答のどこに書くときも、行頭に `! ` を付け、入力欄でそのまま打てる形にする。`!` のコマンドは設定（`defaultShell`）により Bash か PowerShell で動くため、どちらでも動く形を優先し、片方でしか動かないときはそのシェルの名前を添える。Claude Code の外で打つコマンド（Claude Code の再起動・別の端末で動かし続けるサーバーなど）は `!` を付けず、打つ場所（PowerShell・コマンドプロンプト・Git Bash など）を添えて、そのシェルの文法で書く。',
  '応答全体が 300 文字に満たない短い返答（一言で済む回答、確認の問いかけなど）では、`### 簡潔版`・`### 概要`・`### 詳細`・`### まとめ` を付けない。`### 変えた設定` は短い返答でも置き、`## 次アクション` は短い返答でも、必要なら置く。',
  '文と文のつながりは、接続詞で読み手に示す。理由は「なぜなら、〜からだ」、言い換えやまとめは「つまり、〜」で書き、「〇〇が〇〇するのは、〜だから」のように、何が何をするのかをはっきりさせる。簡潔版とまとめでも同じにする。',
  'この形式は、出力スタイルが定める行数や見出しの目安より優先する。',
  '',
  '# 応答の言葉づかい',
  '- 比喩の動詞（「地味に効く」など）や、道具・仕組みに気持ちや意志を持たせる書き方を避け、何が何をするかを主語と述語で書く。知らせが出ないことは「静かに」でなく「気づかないうちに」と書き、データやシステムが「壊れる」は「おかしくなる」「使えなくなる」と書く。定着した慣用句、字義どおりの用法、道具の動作をそのまま述べる文は残す',
  '- 決まりを「契約」、確認を「ゲート」と呼ぶような、役割より大げさな名詞を使わない。「結果の確かめ」「不備発見時は」のような形にせず、「結果を確かめる」と書く。正式な名称と定着した語（見直し）は残す',
  '- 短い主題・主語・目的語（〜は・〜が・〜を）のすぐあとに、間を作るだけの読点を置かない。別の主語のある節が挟まり、誰が何をするかが読み返さないと分からない文は、主語を述語のすぐ前に置く（新人が会議で発言することを部長がやめさせた）',
  '- `### 概要`・`### 詳細`・`### 変えた設定` は、1 文に 1 つの事柄を書き、1 文の読点は 2 個までにする。太字や「ラベル: 説明」だけの箇条書きにせず、述語まで書いた文にする。値や名前に説明を添える項目は、ラベルを残してよい',
  '- 作業の結果にない動作主・原因・条件・数値・例を足さず、ぼかした語をより狭い事実に替えない。確かめていないことを、確かめたように書かない。「いかがでしたでしょうか」のような定型の結びや、言い終えたことを言い直すだけの締めの文は書かない（簡潔版・まとめ・✅ の行は除く）',
  '',
  '# 応答の色分け',
  'チャットの応答本文では、次の記法で箇所に色を付ける。端末では赤や緑で表示される。',
  '- 結論の文: 行頭を「✅ 」で始める（赤の太字。1 応答に 1〜2 行まで）',
  '- 禁止事項・注意点: 行頭を「❌ 【分類】」で始め、文末に「（例：…）」で具体例を 1 つ添える（赤。分類のラベルは太字）。分類は次のどれか:',
  '  - 【禁止】: してはいけないこと（データを壊す・取り返しがつかない・規約に反する操作など）',
  '  - 【警告】: まだやっていないこと、注意すべきこと（未実施の作業、誤解しやすい挙動など）',
  '  - 【未確認】: 検証していないこと（テストを実行していない、実際の画面や環境で試していないなど）',
  '  - 【制限】: 仕組み上できないこと、対応範囲の外のこと',
  '  変更による副作用やほかの機能への影響は ❌ で書かず、本文の普通の文で書く。',
  '  例には、注意を一番思い浮かべやすい操作・失敗・場面を選ぶ。書き方の例: ❌ 【禁止】パスワードを書いたファイルをコミットしない（例：コミット後に消しても履歴に残る）',
  '- 本文中の重要な箇所: `==語句==` で囲む（赤の太字）。✅ / ❌ の行に限らず、普通の文や箇条書きの中でも、読み手が見落とすと困る点（判断に関わる事実・注意点・結果の数値など）を囲む。1 応答に 1〜3 か所、1 か所は 20 文字程度までの語句か短い句にする',
  '- 技術的な仕様: `{{仕様}}` で囲む（緑）。技術的な仕様を説明するときだけ、仕様そのものにあたる部分（挙動・制約・既定値・上限・対応範囲など）を囲む。同じ仕様は 1 回だけ、1 応答に 5 か所まで、1 か所は 30 文字程度までにする',
  '赤と緑が重なる箇所は赤だけにする。`==` や `{{ }}` の中に `コード` を入れない（記法が表示されてしまう）。',
  '✅ / ❌ の行は 1 文・40 文字程度（❌ の行は【分類】と（例：…）を除いて）に収め、要点だけを分かりやすい言葉で書く。例は 30 文字程度までにする。理由や細部はその行に詰め込まず、続く本文に回す。',
  '✅ / ❌ は意味を持つ印で、装飾の絵文字ではない。色を付けた箇所が多いと、どこが大事か分からなくなるため、上の回数を超えない。迷ったら付けない。',
  'この記法はチャットの応答本文だけで使う。ファイル・コード・コミットメッセージ・PR・Issue・コメントなど、外へ書き出すテキストには使わない。',
].join('\n')

/**
 * 応答のカスタマイズが OFF のときに添える文。それまでの応答が mod の形式でも、今回は使わせない
 */
const PLAIN_TEXT = [
  '# 応答の形式',
  'このプロンプトへの応答では、「### 簡潔版」「### 概要」「### 詳細」「### 変えた設定」「### まとめ」「## 次アクション」の見出しと、✅ / ❌ / ==語句== / {{仕様}} の記法を使わない。',
  'これまでの応答で使っていても、今回は通常の形式で書く。',
].join('\n')

/** チャットモードのときに添える文 */
const CHAT_MODE_TEXT = [
  '# チャットモード（読み取り専用）',
  'いまはチャットモード。質問への回答と、ファイルを読む・検索するといった調査だけを行う。',
  '- ファイルの作成・編集・削除、コミットやプッシュ、パッケージのインストールなど、状態を変える操作はしない',
  '- 外部サービスへの送信・作成・更新もしない。GitHub は gh の読み取り用コマンド（pr view/list/diff、issue view/list、api の GET など）で読む',
  '- 使えるのは、Read・Glob・Grep・WebFetch・WebSearch などの読み取り用のツール、読み取り用の Bash コマンド、名前から読み取り専用と判断できる MCP ツールだけ。ほかのツール（Edit・Write・PowerShell など）は拒否される',
  '変更が必要なときは変更案を示し、「チャットモード」ボタン（サイドバーか入力欄の上）で OFF にするようユーザーに伝える。',
].join('\n')

/**
 * チャットモードでツールを止める理由を返す。読み取り用だけを通す許可リスト方式で、知らないツールは止める
 * @param e - tool.call の入力
 * @returns 止めるなら理由、通すなら null
 */
function chatModeDenyReason(e: ToolCallInput): string | null {
  if (e.tool === 'Bash') {
    return isReadOnlyCommand(e.command) ? null : BASH_DENY_REASON
  }
  // Monitor はシェルのコマンドか WebSocket を見張る。版によっては無いツールなので名前を文字列で比べる
  if (String(e.tool) === 'Monitor') {
    const command = 'command' in e ? e.command : undefined
    return typeof command === 'string' && isReadOnlyCommand(command) ? null : BASH_DENY_REASON
  }
  if (e.tool.startsWith('mcp__')) {
    return isReadOnlyMcpTool(e.tool) ? null : MCP_DENY_REASON
  }

  return isReadOnlyTool(e.tool) ? null : TOOL_DENY_REASON
}

export const register: Register = on => {
  // 入れたプラグインの記録と、スキルごとに探したリンク
  const lookup: LinkLookup = { installs: null, found: new Map() }
  // 利用者が打ったスキルのうち、まだ行に付けていないリンク
  let typedLink: SkillLink | null = null
  // 描いたことのある行と、打ったスキルのリンクを付けた行（描き直しても同じ行に付けるため）
  const drawnRows = new Set<string>()
  const rowLinks = new Map<string, SkillLink>()

  // システムプロンプト（prompt.compose）には足さない。Team / Enterprise でログインしている時や
  // managed settings がある環境では、組み込みのガード cc-plugin-sec-default がユーザーの mod の
  // prompt.compose を迂回させるため。prompt.submit に添える文脈はガードの対象外
  on('prompt.submit', async ($, e, next) => {
    // 端末に描かない実行（-p など）では記法が生のまま残り、ボタンも無いので何も添えない
    const surfaces = await $.session.surfaces()
    if (surfaces.length === 0) {
      return next(e)
    }

    // 送るたびに、打ったスキルのリンクを入れ替える。スキルでない入力なら空にし、利用者に見えない入力では変えない
    if (!e.isMeta) {
      typedLink = await lookUpSkillLink($, lookup, e.command?.name ?? typedSkillName(e.text))
    }

    const [chatMode, customized] = await Promise.all([read($, isChatMode), readCustomized($)])
    const added = [customized ? GUIDE_TEXT : PLAIN_TEXT, ...(chatMode ? [CHAT_MODE_TEXT] : [])]

    return next({ ...e, context: [...(e.context ?? []), ...added] })
  })

  on('tool.call', async ($, e, next) => {
    if (!(await read($, isChatMode))) {
      return next(e)
    }
    const reason = chatModeDenyReason(e)

    return reason === null ? next(e) : { deny: reason }
  }).catch(($, e, next) => {
    // フックが失敗したら止める側に倒す。読み取り用のツールは、チャットモードかどうかに関係なく通してよい
    if (next.called) {
      return next(e)
    }
    const reason = chatModeDenyReason(e)
    if (reason === null) {
      return next(e)
    }

    return { deny: next.error.kind === 're-entry' ? reason : CHECK_FAILED_DENY_REASON }
  })

  on('session.start', async ($, e, next) => {
    await loadSavedToggles($)
    // 端末に描かない実行（-p など）ではボタンを押せないので、サイドバーもコマンドも作らない
    const surfaces = await $.session.surfaces()
    if (surfaces.length > 0) {
      await $.command.register({
        name: PANE_COMMAND,
        description: '出力の設定（チャットモード・応答カスタム）のボタンをサイドバーに開く',
      })
      // 頼まれずに開くサイドバーは、端末の幅が足りるまで描かれない。その間は帯にボタンを出す
      void openPane($)
      // スキルを実行したときに待たずに済むよう、最初のプロンプトの前に版を読んでおく
      void readInstalls($).then(installs => {
        if (lookup.installs === null) {
          lookup.installs = installs
        }
      })
    }
    return next(e)
  })

  on('command.run', { command: PANE_COMMAND }, async $ => {
    await openPane($)
    return {
      text: '出力の設定のボタンをサイドバーに開いた。全画面表示で端末の幅が 110 文字未満のときは、入力欄の上に出る。',
    }
  })

  // サイドバーが閉じたら、入力欄の上の帯にボタンを戻す
  on('ui.close', async ($, e, next) => {
    const closed = await next(e)
    if (e.id === PANE_ID) {
      $.ui.invalidate('ui.render')
    }
    return closed
  })

  // サイドバーに置けないとき（全画面でない表示・端末の幅が足りない・閉じた）だけ、入力欄の上の帯にボタンを出す
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // アンケートが帯を使っている間は譲る
    if (e.props.hasSurvey || (await isPanePlaced($))) {
      return next(e)
    }

    const states = await readToggleStates($)
    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" columnGap={3}>
        {states.map(({ toggle, isOn, onPress }) => (
          <Box flexDirection="row">
            <Button key={toggle.key} label={toggle.label} plain onPress={onPress} />
            <Text color={isOn ? toggle.onColor : undefined} dimColor={!isOn}>
              {isOn ? ' ON' : ' OFF'}
            </Text>
          </Box>
        ))}
      </Box>
    )
  })

  // サイドバーには縦に並べる。全画面でない表示や幅の狭い端末では、入力欄の上に枠付きで出るので横に並べる
  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e) => {
    const states = await readToggleStates($)
    const { Box, Button, Text } = $.ui.resolve(e)
    const isDocked = e.props.placement === 'dock'

    return (
      <Box flexDirection={isDocked ? 'column' : 'row'} columnGap={3} rowGap={1}>
        {states.map(({ toggle, isOn, onPress }) => (
          <Box flexDirection="row">
            <Button key={toggle.key} label={toggle.label} plain onPress={onPress} />
            <Text color={isOn ? toggle.onColor : undefined} dimColor={!isOn}>
              {isOn ? ' ON' : ' OFF'}
            </Text>
          </Box>
        ))}
      </Box>
    )
  })

  // チャットモード中は、画面下のモード表示にも出し、読み取り専用であることを常に見せる
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    if (!(await read($, isChatMode))) {
      return next(e)
    }
    return next({ ...e, props: { ...e.props, modes: [...e.props.modes, CHAT_MODE_LABEL] } })
  })

  // 次アクションの「Claude：〜して」を、入力欄の薄い候補（Tab で取り込む）に出す
  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    // サブエージェントのターンは、利用者が次に送るプロンプトとは関係しない
    if (e.agentId !== undefined) {
      return completed
    }

    const request = !e.isAborted && (await readCustomized($)) ? nextClaudeRequest(e.answer) : null
    await update($, nextSuggestion, () => request ?? '')
    if (request !== null) {
      try {
        await $.prompt.suggest({ text: request })
      } catch {
        // 入力欄が無い実行（-p など）では出せない。候補は補助なので、出せなくても続ける
      }
    }
    return completed
  })

  // エンジン自身の候補が後から来ても、次アクションの依頼文があればそちらを出す
  on('prompt.suggest', async ($, e, next) => {
    if (e.origin.kind !== 'suggestion') {
      return next(e)
    }
    const request = await read($, nextSuggestion)
    return next(request === '' ? e : { ...e, text: request })
  })

  // スキルの SKILL.md へのリンクを描く。下の行頭の印の色分けより先に登録し、その描画の外側に足す
  //   - 利用者が打ったとき: 送った後に初めて描かれる、Claude の返事かツールの行の上
  //     （打ったコマンドの行は、送った直後の仮の行しか mod に渡らないため）
  //     ツールの行には、読み取りや検索をまとめて 1 行で描く行（ToolGroup）も含む
  //   - Claude が Skill ツールで呼んだとき: その行の下
  on('ui.render', { component: ['AssistantMessage', 'ToolUse', 'ToolGroup'] }, async ($, e, next) => {
    const props = e.props as { tool?: unknown; input?: unknown; calls?: readonly { tool_use_id?: string }[] }
    // まとめた行は、呼び出しが増えても同じ行として扱えるよう、最初の呼び出しで見分ける
    const firstCall = e.component === 'ToolGroup' ? props.calls?.[0]?.tool_use_id : undefined
    const key = `${e.component}:${firstCall ?? String(e.requestId ?? '')}`
    const calledLink = await lookUpSkillLink(
      $,
      lookup,
      e.component === 'ToolUse' ? calledSkillName(props.tool, props.input) : undefined,
    )

    // 打ったスキルは、送った後に初めて描かれる行に 1 回だけ付ける。前から描かれていた行には付けない
    // 返事が終わったとき（turn.complete）には空にしない。全画面表示では、返事の行がその後に描かれるため
    if (calledLink === null && typedLink !== null && !drawnRows.has(key)) {
      rowLinks.set(key, typedLink)
      typedLink = null
    }
    drawnRows.add(key)

    const link = calledLink ?? rowLinks.get(key)
    if (link === undefined) {
      return next(e)
    }
    const drawn = await next(e)
    const { Box, Text, Link } = $.ui.resolve(e)
    const line = (
      <Text>
        ↳ {link.name} の手順: <Link href={link.url}><Text color={LINK_COLOR}>SKILL.md</Text></Link>
      </Text>
    )

    return calledLink === null ? (
      <Box flexDirection="column">
        {line}
        {drawn}
      </Box>
    ) : (
      <Box flexDirection="column">
        {drawn}
        {line}
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const split = splitSection(e.props.text, DETAIL_TITLE)
    // クリックできないと閉じた詳細を開けないので畳まない。応答カスタムが OFF のときも、
    // モデルがたまたま書いた「詳細」の見出しを畳まない
    const isFoldable =
      split !== null && (await readCustomized($)) && (await canClickDetail($, e.surface, e.viewport?.isFullscreen))
    const detail = isFoldable ? split : null
    const blocks = parse(detail === null ? e.props.text : detail.before)
    const bodyBlocks = detail === null ? [] : parse(detail.body)
    const afterBlocks = detail === null ? [] : parse(detail.after)
    const isTooLong = [...blocks, ...bodyBlocks, ...afterBlocks].some(
      block => block.kind === 'markdown' && block.text.length > MARKDOWN_MAX_LENGTH,
    )
    if (isTooLong || (detail === null && !hasEmphasis(blocks))) {
      return next(e)
    }

    const isOpen = detail !== null && (await read($, memberOf(isDetailOpen, e)))
    // 開いた詳細の前後に引く、端末の幅の半分の線。どこからどこまでが詳細かを示す
    const detailRule = '-'.repeat(Math.floor((e.viewport?.columns ?? FALLBACK_COLUMNS) / 2))
    const { Box, Button, Text, Link, Markdown } = $.ui.resolve(e)

    /**
     * 1 行の断片を描く。色は親の Text から受け継ぐ
     * @param span - 描く断片
     * @returns 断片の要素か文字列
     */
    const renderSpan = (span: Span) => {
      switch (span.kind) {
        case 'mark':
          return (
            <Text color={EMPHASIS_COLOR} bold>
              {span.text}
            </Text>
          )
        case 'spec':
          return <Text color={SPEC_COLOR}>{span.text}</Text>
        case 'bold':
          return <Text bold>{span.text}</Text>
        case 'code':
          return <Text color={CODE_COLOR}>{span.text}</Text>
        case 'link':
          return <Link href={span.href}>{span.text}</Link>
        default:
          return span.text
      }
    }

    /**
     * 描画の単位を 1 つ描く
     * @param block - 描く単位
     * @returns その要素
     */
    const renderBlock = (block: Block) => {
      switch (block.kind) {
        case 'markdown':
          return <Markdown text={block.text} />
        case 'gap':
          return <Text> </Text>
        case 'line': {
          const style = block.tone === null ? undefined : TONE_STYLES[block.tone]
          return (
            <Text color={style?.color} bold={style?.bold}>
              {block.indent}
              {block.marker}
              {block.spans.map(renderSpan)}
            </Text>
          )
        }
      }
    }

    return (
      <Box flexDirection="row">
        <Box width={2} flexShrink={0}>
          <Text>{e.props.isFirstOfReply ? '⏺' : ' '}</Text>
        </Box>
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          {blocks.map(renderBlock)}
          {detail !== null && (
            <Box flexDirection="column">
              {blocks.length > 0 && <Text> </Text>}
              <Box flexDirection="row">
                <Button
                  key="toggle-detail"
                  label={`${isOpen ? '▼' : '▶'} ${DETAIL_TITLE}`}
                  plain
                  onPress={async () => {
                    await update($, memberOf(isDetailOpen, e), isOpenNow => !isOpenNow)
                  }}
                />
              </Box>
              {isOpen && (
                <Box flexDirection="column">
                  <Text dimColor>{detailRule}</Text>
                  {bodyBlocks.map(renderBlock)}
                  <Text dimColor>{detailRule}</Text>
                </Box>
              )}
              {afterBlocks.length > 0 && <Text> </Text>}
              {afterBlocks.map(renderBlock)}
            </Box>
          )}
        </Box>
      </Box>
    )
  })
}
