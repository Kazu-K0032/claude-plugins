# 通信と画面を測る（code-audit）

`--urls` のとき、手順 7 で、`pages` の画面のルートを開いて測り、基準と比べて問題を探すときに読む。開く URL は、`browser-check.md` の「どの URL で確かめるか」に従う。コードを読むだけでは、1 回の表示で実際に流れる通信の本数・順・大きさや、表示の速さ・ずれ・メモリ・コンソールの出力が分からないため。開いて読むだけの計測のため、手元の外のサーバーでも行う。

## 目次

- 測る前に
- 測るもの
- 基準と重大度
- 通信の問題を探す
- 測れないもの
- コードで原因を確かめる
- レポートに書く

## 測る前に

- 開くページは 10 件までにし、超えたら一覧で選んでもらう。手元の外のサーバーにも負荷をかけるため
- 1 回目の読み込みの通信に、開発サーバーの印（`/_next/webpack-hmr`・`/@vite/client`・`__webpack_hmr` など）があれば、開発サーバーとして扱う。開発サーバーは本番のビルドより遅く、開発のときだけの二重の呼び出し（React の Strict Mode など）やログも入る。そのため、時間・メモリ・通信の大きさ・圧縮・キャッシュ・DOM の要素数・ログの値では判定せず（通信の失敗・混在・コンソールのエラーだけを見る）、注記にそのことと、本番のビルド（例：`next build` の後に `next start`）で測り直す案を書く
- ページごとに 3 回開く。各回の前に、`read_network_requests` と `read_console_messages` を `clear: true` で読み、前の記録を消す。件数の上限（`limit`）は大きい値（例：1000）で指定する。既定のままだと一部しか読まず、本数や遅い通信が実際より少なく出るため。返った件数が上限と同じなら、注記に「過小の可能性」と書く
- 開いた後、`document.readyState` が `complete` になり、通信が 2 秒止まるまで待つ。画面が後から取りに行く通信も数えるため。ただし最大 30 秒で打ち切り、その時点の値で測って、注記に「通信が止まらなかった」と書く（定期的に通信する画面で、計測が終わらなくなるため）
- 時間の値は 3 回の中央値を、通信の本数と順・コンソールは 1 回目を使う。1 回目と 2 回目以降で差が大きければ、キャッシュの効き方として控える

## 測るもの

`javascript_tool` で読むのは、下の表の値だけにする。保存領域・Cookie・フォームの値は読まない（`browser-check.md` の「確かめる」）。

| 分類 | 読むもの |
| --- | --- |
| 読み込み | `performance.getEntriesByType('navigation')` の `responseStart`（TTFB）・`domContentLoadedEventEnd`・`loadEventEnd`。`getEntriesByType('paint')` の `first-contentful-paint`（FCP） |
| 最大の表示 | `PerformanceObserver` の `largest-contentful-paint` を `buffered: true` で読み、最後のエントリーの `startTime`（LCP） |
| 表示のずれ | `PerformanceObserver` の `layout-shift` を `buffered: true` で読み、`hadRecentInput` が false の `value` の合計（CLS。セッションの区切りを入れない簡易の値） |
| メインスレッド | `PerformanceObserver` の `longtask` を `buffered: true` で読み、本数と合計時間。読めれば `long-animation-frame` も |
| 通信 | `read_network_requests` のメソッド・URL・状態と、`getEntriesByType('resource')` の `name`・`initiatorType`・`startTime`・`duration`・`responseEnd`・`transferSize`・`encodedBodySize`・`decodedBodySize`・`renderBlockingStatus` |
| 量 | 通信の本数・`transferSize` の合計・別オリジンの数 |
| DOM | `document.body.querySelectorAll('*').length` |
| 画像 | 各 `img` の `currentSrc`・`naturalWidth`・`naturalHeight`・`clientWidth`・`clientHeight` と `devicePixelRatio`、その画像の `transferSize` |
| メモリ | `performance.memory.usedJSHeapSize`（Chromium だけの、標準でない値）。読み込みの後と、同じオリジンの `pages` のリンクを 5 回往復した後 |
| コンソール | `read_console_messages` のレベルごとの件数（エラー・警告・ログ・情報・デバッグ）と、各メッセージの先頭 200 文字 |

- 値が読めないとき（対応していないブラウザ・別オリジンで 0 など）は、「測れない」と書き、推測で埋めない
- メモリのリンクの往復は、画面の遷移だけで、送信・削除のボタンは押さない

## 基準と重大度

基準は、次の順で使う。

1. リポジトリの非機能要件（`docs/specs/` など）に数値があれば、それを使う。超えたものは high にする。要件を満たさない作りのため（`viewpoints.md` の重大度）
1. 要件に無ければ、下の一般的な基準を使う。「不良」を超えたものは medium、「良好」と「不良」の間は low にする。high にしないのは、1 台・1 回の実験室の値で、web.dev は利用者の 75 パーセンタイルで評価するため

| 指標 | 良好 | 不良 | 出典 |
| --- | --- | --- | --- |
| LCP | 2.5 秒以下 | 4.0 秒超 | [web.dev: LCP](https://web.dev/articles/lcp)・[Defining the Core Web Vitals metrics thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds) |
| CLS | 0.1 以下 | 0.25 超 | [web.dev: CLS](https://web.dev/articles/cls) |
| FCP | 1.8 秒以下 | 3.0 秒超 | [web.dev: FCP](https://web.dev/articles/fcp) |
| TTFB | 0.8 秒以下 | 1.8 秒超 | [web.dev: TTFB](https://web.dev/articles/ttfb) |
| DOM の要素数 | 約 800 以下 | 約 1,400 超 | [Avoid an excessive DOM size](https://developer.chrome.com/docs/lighthouse/performance/dom-size) |
| 通信の合計 | 1,600 KiB 未満 | 5,000 KiB 超 | [Avoid enormous network payloads](https://developer.chrome.com/docs/lighthouse/performance/total-byte-weight) |
| 長いタスク | 50 ms を超えるタスクが無い | — | [MDN: PerformanceLongTaskTiming](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongTaskTiming) |
| 画像の大きさ | 表示の大きさ（`devicePixelRatio` を掛ける）に合う | 縮めて減る量の見込みが 4 KiB 以上 | [Properly size images](https://developer.chrome.com/docs/lighthouse/performance/uses-responsive-images) |

- 長いタスクは、本数と合計時間を書き、合計が 200 ms を超えれば low にする。操作への反応（INP の良好）を妨げうるため
- 画像の減る量の見込みは、`transferSize ×（1 − 表示の画素数 ÷ 元の画素数）` で数える。JPEG・PNG のままで 8 KiB を超える画像は、新しい形式（WebP・AVIF）の検討を low で添える。変換した後の大きさは測れないため、要確認にする
- メモリは一般的な基準が無いため、値を注記に書くだけにする。リンクの往復で 5 回とも増え続けたときだけ、解放漏れの疑いとして low の要確認にする。`performance.memory` は粗い値のため

コンソールは、次で判定する。

| 出力 | 重大度 |
| --- | --- |
| アプリのコードから出たエラー（未処理の例外・Promise の拒否を含む） | medium |
| 警告（非推奨の API・フレームワークの警告など） | low |
| 本番のビルドで出るログ・情報・デバッグ（`console.log` など） | low。コードの `console.log` を Grep し、本番で消す設定（例：Next.js の `compiler.removeConsole`）があるかも確かめる |

開発サーバーでは、ログ・情報・デバッグを判定しない。開発のときだけの出力が混ざるため。

## 通信の問題を探す

| 種類 | 通信の記録で見ること | コードで確かめること | 重大度 |
| --- | --- | --- | --- |
| 重複 | 1 回の読み込みで、同じメソッドと URL の通信が 2 回以上ある | 呼び出し元が 2 か所あるか、同じ処理が 2 回動くか | medium |
| 要らない通信 | 応答を画面が使っていなさそうな通信 | 呼び出し元が応答を使っているか。使う項目が一部だけか | medium |
| 取りすぎ | `transferSize` の大きい通信、件数の指定が無い一覧の通信 | ページングしているか、要る列・関連だけを取っているか | medium |
| 直列 | ある通信の `startTime` が別の通信の `responseEnd` より後で、前の結果を使っていない | `await` を順に並べていないか。並列にできるか | medium |
| 失敗 | 状態が 4xx・5xx の通信 | 呼び出す URL と引数、ルートの処理 | medium |
| 混在 | `https` のページの中の `http` の通信 | 読み込む URL の書き方 | medium |
| 圧縮 | 文字の応答で、`encodedBodySize` と `decodedBodySize` が同じで 1 KiB を超える | サーバー・配信の圧縮の設定 | low |
| 描画を止める | `renderBlockingStatus` が `blocking` の CSS・スクリプト | 読み込み方（`async`・`defer`・分割） | low |
| キャッシュ | 2 回目以降も、同じ通信が同じ大きさ・時間で流れる | キャッシュと再検証の設定 | low |
| 遅い | 所要時間の長い通信の上位 5 件 | その通信の処理（クエリ・外部 API の呼び出し） | 要件に通信の時間の数値があれば、超えたものを high。無ければ、通信の時間だけでは指摘にせず、LCP・TTFB が不良のときの原因の候補として添える |

開発サーバーでの重複は、Strict Mode の二重の呼び出しのことがあるため、要確認にする。

## 測れないもの

次は Claude in Chrome では測れないため、注記の「測れないもの」に書く。開発者ツールの画面と、回線・CPU の設定を使えないため。

- Lighthouse の点数、Coverage（使われていない JS・CSS の量）、ヒープのスナップショット
- 回線や CPU を遅くした計測、同時アクセスなどの負荷
- サーバーの内部の処理時間の内訳
- INP（操作への反応の遅さ）。操作を測る手順を持たないため
- 別オリジンで、`Timing-Allow-Origin` や CORS が無く 0 になる値

アクセシビリティと SEO は、code-audit の観点の外のため測らない。

## コードで原因を確かめる

- 見つけた通信は、URL のパス（`/api/users` など。`[id]` に当たる部分は省く）でコードを Grep し、呼び出し元とルートの処理を Read して、原因を確かめる
- 画像・スクリプト・CSS は、ファイル名でコードと設定を Grep する
- 通信の問題とコンソールのエラーは、コードで原因を確かめたものだけを指摘にする。確かめられなければ、「ブラウザで見つけたもの」として根拠を「ブラウザでの観察」にする
- 基準を超えた指標（LCP・CLS など）は、原因の候補（大きい画像・描画を止める CSS・長いタスクを出したスクリプトなど）を添える。原因をコードで特定できなければ、そのことを書く

## レポートに書く

`browser-check.md` の「レポートに書き足す」と同じレポートに書く。

- 冒頭の注記に、測ったページごとに 1 行足す。「<パス>（手元 / 手元の外）：LCP <秒>・CLS <値>・FCP <秒>・TTFB <秒>・通信 <本数> 本 / <KiB>・DOM <要素数>・長いタスク <本数>・ヒープ <MB>・コンソール エラー <件> / 警告 <件> / ログ <件>」の形にする。開発サーバーで測ったときは、そのことも書く
- 注記に「測れないもの」を 1 行足す
- 見つけたものは、B1・B2… の id を付け、重大度の見出しの末尾に足す
- 各件には、種類・ページ・確かめた場所（手元か手元の外か）・測った値と基準（要件の数値か、一般的な基準とその出典）・通信やメッセージ・呼び出し元とルートの処理（ファイル:行）・直し方を書く。根拠の種類は「ブラウザでの計測」とする
- URL のクエリの値は書かない。コンソールのメッセージは、トークン・メールアドレスなどを `[REDACTED]` に置き換えて書く。秘密や個人の情報が入りうるため
