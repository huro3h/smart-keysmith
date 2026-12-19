---
name: smart-keysmith
description: smart-keysmith(プリセットごとのランダムパスワードをポップアップに一覧表示してコピーする Chrome 拡張 MV3)を直すとき・機能を足すときに使う。1クリックコピーを採らない理由、プリセットと自動の名前の持ち方、生成アルゴリズム、E2E での確認方法とハマった点。
---

# smart-keysmith

## 読み方

この SKILL.md には、どの作業でも要ることだけを書いている。詳しいことは `references/` に分けてあるので、**触る場所に合うファイルだけを読む**。

| 読むとき | 読むファイル |
|---|---|
| プリセットとその保存を触るときに読む | `references/presets.md` |

`references/` に書き足すときも、コードを読めばわかる値(色・大きさ・並び)は書かず、理由・ハマりどころ・採らなかった案を書く。SKILL.md は 20KB を超えないようにする。

## 前提と採らなかった案

claude.ai のアーティファクト「Passgen プリセット」(Web ページ)を、ページを開かずに使えるよう拡張にしたもの。
名前の Smart Keysmith は鍵職人(プリセットの条件どおりに鍵を作る)の意味。
生成アルゴリズムと初期プリセットはアーティファクト版と同じ(`generator.js`)。プリセットの編集と JSON の書き出し/読み込みはオプション画面にある。
アーティファクト版の書き出し(`id` なしの配列)もそのまま読める(移行用)。

**ポップアップに全プリセットのパスワードを並べ、横のボタンでコピーする**作り。「使用中」のプリセットの概念・
右クリックメニュー・background・offscreen は持たない(`presetId` も保存しない)。
**アイコン1クリックで「使用中」のプリセットをコピーする**作り(popup なし、`action.onClicked` → offscreen document で
`execCommand("copy")`、右クリックメニューでプリセット切り替え、バッジで結果表示)は採らない。その作りにするときの落とし穴:

- `default_popup` があると `action.onClicked` は発火しない。
- service worker には `navigator.clipboard` がない。offscreen document でも `writeText` は
  フォーカスがなくて失敗するので、textarea + `execCommand("copy")`(`clipboardWrite` 権限)が要る。
- アクションの右クリックメニューは上位 6 件まで(`ACTION_MENU_TOP_LEVEL_LIMIT`)。7 件目以降は
  **エラーにならず黙って表示されない**(Brave Nightly で確認)。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `generator.js` | 生成ロジック・`DEFAULT_PRESETS`・`normalizePreset`・`presetLabel`。chrome API に触れない(Node でテストできる) |
| `settings.js` | `loadSettings()`。`platform.js` から読んで正規化する。ポップアップとオプション画面で共用 |
| `popup.html` / `popup.js` / `popup.css` | 全プリセットのパスワード一覧とコピーボタン |
| `options.html` / `options.js` / `options.css` | プリセットの編集画面(`options_ui`, タブで開く) |
| `platform.js` | 拡張に依存する処理 (chrome.storage / manifest の version / オプション画面を開く / ファイルへの書き出し)。Web 版は `web/platform.js` に差し替わる |
| `export-file.js` | 書き出し先(選んだフォルダのハンドルとファイル名)の記憶と上書き。拡張だけ(Web 版のビルドには入れない) |
| `web/` | Web 版。下の「Web 版」 |
| `test/generator.test.mjs` | `node --test test/` |

権限は `storage` だけ。background はない。

## ポップアップ

- 開くたびに全プリセットで生成し直す(生成したパスワードはどこにも保存しない)。
- 見た目: 左上に「Smart Keysmith」を小さめのグレーで出し、その右に `chrome.runtime.getManifest().version` を
  薄く添える(manifest の version を上げれば自動で変わる)。右上に「すべて再生成」(rotate-cw)・
  「プリセットを編集」(歯車 settings)をアイコンだけで並べる。コピーボタンも copy アイコンだけで、
  押したら 1.5 秒チェック(失敗時は ×)に変える。アイコンはすべて Lucide 系の線画を `popup.js` に定数で持ち、
  `title` / `aria-label` を付ける。オプション画面の「複製」(copy-plus)とはここで見分けている。
- コピーは `navigator.clipboard.writeText`。ポップアップはフォーカスを持つので権限なしで通る。
- **長いパスワードは CSS で 1 行にして右端を「…」にする**(`.pw` の `text-overflow: ellipsis`)。
  JS で文字数を切らずに CSS に任せるのは、欄の幅いっぱいまで見せるため。`.pw` の中身は全文。
  コピーは生成した値をクロージャで持ってそれを書き込む。エラー文の行(`.pw.err`)だけは折り返す。
- オプション画面は生成できない条件を保存しないので、ポップアップで `generate` が throw するのは
  壊れたデータのときだけ。その行はエラー文を出してコピーボタンを無効にする。

## 生成アルゴリズム(Web 版と同一)

- 初期プリセットの記号は `COMMON_SYM`(`!@#$%&*-_+=?`)まで。ASCII 記号 32 種すべては、引用符・`\`・括弧・`<>` などを
  弾くサイトが多く使いにくいので使わない。`^` も弾くサイトがあるので入れない。`+ = ? .` は
  経験上多くのサイトで通る。強さは長さで稼ぐ(32 文字で約 199 bit)。

- `rand(n)` は Uint32 の棄却法で剰余の偏りを消している。`Math.random` に置き換えない。
- `each`(各文字種を最低1文字)は、位置をシャッフルして文字種ごとに別の位置へ1文字ずつ
  上書きする。`alphaStart` で先頭を英字に上書きした結果、文字種が欠けることがあるので
  最後に検査して引き直す。

## Web 版 (web/)

`smart-keysmith.huro3h.com`。Cloudflare Workers の静的アセットだけ (Worker のコードなし)。
huro3h.com のゾーンは `huro3h@gmail.com account` (`wrangler whoami` の 1 つ目) にあり、custom domain で
DNS と証明書は自動で付く。`wrangler.jsonc` は account_id が入るので git 管理外、`wrangler.example.jsonc` を追跡する。

- UI は claude.ai のアーティファクト版に合わせた 1 ページ構成: 上にポップアップと同じ
  パスワード一覧、歯車で下に編集欄 (#settings) を開け閉めする (遷移しない。開いているかは localStorage に覚える)。
  一番下に「仕組み」の details。アーティファクトは公開範囲がプランで絞られるおそれがあるので自分のドメインで運用する。
- Web 版だけ、一覧の各行のコピーボタンの左に再生成ボタン(rotate-cw)を出し、その行だけ作り直す。一覧が長いと右上の
  「すべて再生成」が遠いため。拡張のポップアップには出さない。切り替えは `platform.js` の
  `ROW_REGEN`(拡張 false / Web true)。
- ロジックは拡張と共用する。拡張に依存するのは `platform.js` だけ(保存先・`onPresetsChanged`・`VERSION`・`openEditor`)。
  **新しく chrome API を使うときは `platform.js` に足し、`web/platform.js` にも同じ名前で実装する**。
  編集欄で保存すると `onPresetsChanged` で一覧を描き直す (拡張では chrome.storage.onChanged)。
- HTML と CSS は Web 版専用 (`web/index.html` / `web/web.css`)。拡張の popup.css と options.css は `.pw` などが
  ぶつかるので読まない。`index.html` の id は popup.html / options.html と同じにする。**`build.mjs` は拡張の HTML の
  id が index.html に全部あるか検査する**ので、拡張のフォームに欄を足したら index.html にも足す。
  共用 JS が付けるクラスを変えたら web.css も合わせる。
- スマホ: HTML5 のドラッグはタッチでは始まらない (iOS は長押しが要る) ので、`enableDragReorder` に
  Pointer Events (`pointerType !== "mouse"`) で指を追う経路がある。マウスは HTML5 のまま。ハンドルに
  `touch-action: none` が要る (web.css。無いと指の動きがスクロールに取られる)。行を DOM で動かすと
  ポインターキャプチャが外れることがあるので move / up は window で受ける。`(pointer: coarse)` で当たり判定を広げている。
  確認は `hasTouch` / `isMobile` のコンテキストで CDP の `Input.dispatchTouchEvent` を送る。iPhone の Chrome と Safari の
  実機で確認済み。
- iPhone の Chrome (WKWebView) は中身が画面より短いとバウンスせず、引っ張ってリロードが効かない。編集欄を閉じた
  一覧は画面より短いので、`(pointer: coarse)` で body を `calc(100lvh + 1px)` にしている (実機で直ったことを確認)。
- ファビコンは `icons/icon.svg` をビルドでそのままコピーする (拡張のアイコンを直せば Web 版も変わる)。
  iPhone のホーム画面用の `web/apple-touch-icon.png` (180px) は、iOS が透明部分を黒く塗るので白地に鍵を 7 割で置いた
  `web/apple-touch-icon.svg` から `rsvg-convert` で書き出して追跡している。鍵の形や色を変えたらこちらも直して書き出し直す。
- バージョン表示は manifest.json の version をビルドで埋め込む。拡張を上げたら `npm run deploy` し直す。
- `web/_headers` の CSP は `connect-src 'none'`・inline script なし。共用コードに inline script や
  外部読み込みを入れると Web 版で動かなくなる。
- huro3h.com のゾーン設定で、Cloudflare が HTML にスクリプトを差し込む。どちらも CSP でブロックされて実行されない。
  - Web Analytics (cloudflareinsights の beacon): 設定ルール「smart-keysmith: Web Analytics を止める」
    (`http.host eq "smart-keysmith.huro3h.com"` → Disable RUM) でこのサブドメインだけ止めている。
  - ボット対策の JS 検出 (`/cdn-cgi/challenge-platform/`): 残す。ゾーン全体の設定。
    CSP で許すとページから通信が起きるので許さない。コンソールに CSP 違反が 2 件出るのはこれで、「仕組み」に説明を書いてある。
  - wrangler の OAuth トークンではゾーン設定 (bot_management / rum) を読めない。変えるときはダッシュボードで。
- 確認は `npm run dev` (wrangler dev) に Playwright で。`localhost` は clipboard 権限を `grantPermissions` で付けられる。

## E2E で確認するとき

`browser-testing` skill の Recipe B(Playwright + Brave Nightly)で読み込む。

- background がないので service worker から拡張 id を取れない。**未パッケージ拡張の id は
  ディレクトリの絶対パスの SHA-256 の先頭 32 桁(hex)を `a`〜`p` に写したもの**なので、Node 側で計算する。
- オプション画面もポップアップも `chrome-extension://<id>/options.html` / `popup.html` を普通のタブで
  開けばそのまま動く。storage はその拡張ページの `page.evaluate(() => chrome.storage.local.get(null))` で読める。
- **ツールバーアイコンのクリックは Playwright から押せない**ので、ポップアップが開くこと自体は手動で確認する。
- 歯車を押したときに**オプション画面のタブがもう開いていると、Chrome は新しいタブを開かずにそのタブを
  前に出すだけ**。新しいタブが開くのを待つテストは、先にオプション画面のタブを閉じておく。
- ドラッグは `page.dragAndDrop('#presets li:nth-child(3) .drag-handle', ...)` で本物の HTML5 ドラッグが起きる。
- コピー結果は `pbpaste` で読む(実機の OS クリップボードに入る = 自分のクリップボードを上書きする)。
  `grantPermissions` で `chrome-extension://` の origin に clipboard-read を付けようとすると
  "Permission can't be granted to opaque origins" で失敗する。ポップアップのタブは `bringToFront()` してから
  コピーボタンを押す(フォーカスがないと `writeText` が失敗する)。

## README のスクリーンショット

`docs/popup.png`(380px 幅の body)と `docs/options.png`(720px 幅のフルページ)。どちらも
**新しいプロファイルの初期プリセットのまま**、`deviceScaleFactor: 2` で撮る(公開リポジトリなので、
テストで作ったプリセット名などを写さない)。拡張ページを普通のタブで開けば撮れるので、E2E と同じ
読み込み方で `popup.html` は `locator('body').screenshot()`、`options.html` は `fullPage: true`。
見た目を変えたら撮り直す。

## アイコン

`icons/icon.svg`(鍵の線画)から `rsvg-convert` で 16/32/48/128 を書き出す。

色はワークスペース標準の `#1A73E8` ではなく**ターコイズの `#0FA3B1`**。
ターコイズ系(`#0FA3B1` / `#00B5B8` / `#0E8C99`)の中で、明るい・暗いツールバーの両方で見やすい
(コントラスト比 白地 3.0 / 暗地 4.0)ので `#0FA3B1` にしている。ポップアップやオプション画面の
アクセント色(`#1a73e8`)はアイコンとは別。
