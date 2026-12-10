# Pitfalls: UI・スタイリング & 環境設定

UI 実装、外部 API 連携、環境変数、モノレポ設定における落とし穴と回避法です。

---

### Biome の Markdown 非対応

- **問題**: `pnpm check` で `.ai/*.md` や `.docs/*.md` のフォーマットやリンク切れを検出しようとする。
- **実際**: Biome 2.x は Markdown をパース/チェックしない。ドキュメントの整合性確認は手動または専用スクリプトで行う。

---

### 環境変数の追加・変更時の CI 設定（`.github/workflows/ci.yml`）更新漏れ

- **問題**: `apps/web/src/env/client.ts` や `server.ts` に必須環境変数を追加した際、ローカルの `.env` のみ更新して `.github/workflows/ci.yml` の `env` を更新し忘れると、GitHub Actions CI の Test / Build で Zod バリデーションエラーが発生して CI が失敗する。
- **回避法**: 環境変数を追加・変更した際は、必ず `.github/workflows/ci.yml`（`check-and-test` ジョブ）に対応するダミー環境変数を追記する。

---

### 外部 UI / API 連携追加時の CSP（Content Security Policy）設定漏れ

- **問題**: Google Picker などの iframe 埋め込み型 UI や外部 API を追加した際、`apps/web/src/start.ts` の CSP ミドルウェアで許可していないと、ブラウザにより通信や埋め込みがブロックされる。
- **回避法**: iframe を使用する場合は `frame-src`、クライアントから直接呼び出す外部 API がある場合は `connect-src` に対象ドメインを明示的に追加する。

---

### Google Picker API の `setEnableDrives(true)` とルートフォルダ選択の制約

- **問題**: `DocsView(ViewId.FOLDERS)` に `setEnableDrives(true)` を設定するとマイドライブが表示されなくなる。また Google Picker はマイドライブ直下（root）そのものを選択状態にできない。
- **回避法**: マイドライブ用（`setParent("root")`）と共有ドライブ用（`setEnableDrives(true)`）の 2 つの独立した `DocsView` を登録する。

---

### 親コンテナのパディングとネガティブマージンの不整合による水平オーバーフロー

- **問題**: 親コンテナが `p-4 sm:p-6` とモバイル時に縮小されているにもかかわらず、子要素で `-mx-6` を固定指定してしまうと、モバイル画面で左右 8px ずつ画面外へ飛び出し、水平スクロール（横揺れ）が発生する。
- **回避法**: ネガティブマージンは必ず親要素のレスポンシブパディングと完全に同一のブレークポイントと値で指定する（例: `-mx-4 sm:-mx-6 px-4 sm:px-6`）。

---

### ページ最外層への安易な `overflow-x-hidden` 付与によるスマートヘッダー（`useScrollHeader`）機能停止

- **問題**:
  - モバイルでの横スクロール（テーブルやバッジのはみ出し等）を防ごうとして、ページコンポーネントの最外層ラッパーに `overflow-x-hidden` を付与してしまう。
  - W3C CSS 仕様上、片方の軸に `visible` 以外（`hidden`）が設定されると、もう一方の軸（`overflow-y`）も自動的に `auto` 扱いとなる。
  - ラッパーの使用高さが `height`、`max-height`、レイアウト上の制約などで制限され、内容がその高さを超える場合、要素内で縦スクロールが発生する。
  - 要素内のスクロールでは `window.scrollY` は変化しないため、`window` のスクロールに依存する `useScrollHeader` や `SubHeader` の隠蔽・復帰挙動が反応しなくなる場合がある。
- **回避法**:
  - 横スクロールの防止・抑制は、テーブル等の対象要素単体を囲むコンテナ（`<div className="overflow-x-auto">`）で局所的に完結させる。
  - ページルートや外層ラッパーに安易に `overflow-x-hidden` を付与せず、常にブラウザのネイティブな `window` 縦スクロールを維持する。

---

### ドキュメント・設定ファイルにおけるローカル絶対パス（`file:///`）の混入

- **問題**:
  - AI エージェントのチャット出力用リンク指示（`file:///...` スキームの絶対パスリンク）に引きずられ、リポジトリにコミット・管理するドキュメント（`GEMINI.md`、`.ai/*.md`、`.agents/skills/...` 等）にまで `file:///c:/Users/...` のようなローカル絶対パスを記述してしまう。
  - 他の開発者環境や GitHub Web 上でリンク切れを引き起こすだけでなく、OS のローカルユーザー名や環境固有パスなどの情報が Git履歴に漏洩する。
- **回避法**:
  - コミット対象となるドキュメント内の Markdown リンクは、**必ずリポジトリ内相対パス（例: `./.ai/invariants.md`、`../invariants.md` 等）** で記述する。
  - チャット返答用の絶対パスリンクと、コミットするドキュメントの相対パスリンクの責務を厳格に区別し、ドキュメント変更時はコミット前に `file:///` や `Users/` が残存していないか確認する。

---

### iOS Safari における入力欄フォーカス時の自動ズーム（フォントサイズ 16px 未満）

- **問題**: モーダルやフォーム内の `<input>`、`<textarea>` に `text-sm`（14px）等の 16px 未満のフォントサイズが指定されていると、iOS Safari でフォーカス時に画面全体が勝手に拡大（自動ズーム）され、ボタンが隠れたりレイアウト崩れが発生する。
- **回避法**: プロジェクト内のすべての入力欄（サブアカウント作成、リカバリーコード入力、パスコード入力など）は、モバイル表示時に必ず `text-base`（16px）以上を維持する（デスクトップで縮小する場合は `text-base md:text-sm` 等にする）。

---

### Driver.js ガイドツアーにおける誤離脱とUI操作必須ステップの設計

- **問題**:
  1. `allowClose: true` のままにすると、暗い背景オーバーレイを誤クリックしただけでツアーが不意に終了してしまい、離脱したユーザーが二度とツアーを体験できなくなる。
  2. 画面上のボタン（例: 暗号化ヒントの「🔒 クリックして表示」）を押させたいステップで、ポップオーバー側にも「次へ」「完了」ボタンが表示されていると、ユーザーが画面のボタンを押さずに次へ進んでしまい、未復号のまま完了扱いになってデータやUIの状態不整合が発生する。
  3. 画面間を跨ぐツアー（ダッシュボード ➔ 詳細 ➔ ダッシュボード後半）において、URLクエリ（`?onboarding=part2`）の復帰ロジックに「初回オンボーディング未完了（`needsOnboarding`）」のガードを入れてしまうと、既存アカウントやツアー再開時に後半ツアーが拒絶されて起動しなくなる。
  4. **`nextButton` / `previousButton` への直接 DOM `addEventListener` の不発**: Driver.js は内部で `document` にキャプチャフェーズ（`capture: true`）のクリックリスナーを登録し、`stopImmediatePropagation()` を実行する。そのため、`onPopoverRender` 内で `popover.nextButton.addEventListener("click", ...)` を登録してもイベントが到達せず発火しない。
  5. **単一ステップツアーでの `previousButton` 自動 disabled 化と離脱時の完了誤認**: Driver.js は先頭ステップ（`isFirstStep()`）で `previousButton` を自動的に `disabled` かつ `driver-popover-btn-disabled` にする。これを単一ステップツアーのサブアクション（「このまま家族設定を見る」等）に流用すると非活性のままになる。また、単一ステップツアーは常に `isLastStep()` が true になるため、終了フック（`onDestroyStarted`）で `driver.isLastStep()` を完了判定に含めていると、背景クリックや閉じるボタン等の離脱でも「ツアー完了」と誤認される。
- **回避法**:
  1. 通常の手動ツアーでは `allowClose: false` を指定して背景クリックによる離脱を禁止し、離脱はポップオーバー右上の「×」ボタンに一元化する。
  2. UIボタン操作が必須のステップでは `popover.showButtons: ["previous", "close"]` を設定し、ポップオーバーの「次へ」ボタンを物理的に非表示にする。UI側のボタンクリック時にツアーを一時閉じ（`onRevealStart`）、処理完了後に次のツアーを自動再開（`onRevealSuccess`）させる。
  3. URLクエリに `onboarding=part2` や `onboarding=modal` などの明示的なシグナルがある場合は、完了フラグの有無に関係なく素直にフェーズを復元・起動する。
  4. 完了や戻るのアクションは DOM イベントではなく、Driver.js 公式の `onDoneClick`、`onPrevClick`、`onCloseClick` コールバックで宣言的に実装する。
  5. 単一ステップで `previousButton` をサブアクションとして使う場合は、`onPopoverRender` で `removeAttribute("disabled")`、`disabled = false`、`pointerEvents = "auto"` を指定して強制活性化する。また完了判定は `isLastStep()` に頼らず、`onDoneClick` で明示的に立てたフラグのみで行う。

---

### オンボーディング完了処理におけるレスポンシブ即時完了とクエリ消去によるレースコンディション

- **問題**:
  - オンボーディングの「スキップ」や「ツアー完了」時、ユーザー体験向上のためサーバー通信待ちの前にレスポンシブにローカル状態（`phase = "completed"`）を更新し、同時に URL クエリ（`?onboarding=...`）を消去することがある。
  - しかし、クエリ消去によってコンポーネントが再レンダリングされ、ダッシュボード等の自動初期化 effect が再発火する。
  - この時、Convex 等のバックエンド更新とキャッシュ（TanStack Query / authUser）の反映には通信遅延（数十〜数百ms）があるため、キャッシュ上はまだ未完了（`needsOnboarding === true`）のままとなる。
  - その結果、新規家族（レコード件数 0）などで「初回モーダルを自動表示する」ロジックが誤って再発火し、スキップしたはずのモーダルが再オープンするレースコンディションが発生する。
- **回避法**:
  - **Single Source of Truth**: クライアントローカルで `phase === "completed"` となった時点で、キャッシュの遅延に関わらず未完了判定を即時無効化（`if (phase === "completed") return false;`）する。
  - **状態機械の防衛**: `showModal` に `if (phase === "completed") return;` ガードを設け、完了状態からモーダル表示への逆戻りを防止する。
  - **初期化 effect の責務限定**: ダッシュボード等の自動起動 effect では `if (phase !== "idle") return;` を設け、既に進行中または完了状態の場合は自動判定を確実にスキップする。

---

### iOS WebKit（特に PWA）における `window.scrollTo({ behavior: "smooth" })` のドラッグ連続呼出しによるキューイング暴走

- **問題**:
  - インデックススクロールバーやシークバー等のタッチドラッグ操作時に、移動イベント（`touchmove` / `pointermove`）の都度 `window.scrollTo({ behavior: "smooth" })` を高頻度で呼び出すと、iOS WebKit（特にホーム画面追加した PWA 環境）でスクロールアニメーションが競合・内部キューイングされる。
  - その結果、指を離した後もキューが消化されるまで画面が勝手にスクロールし続け、目的位置を大幅にオーバーランしたり制御不能になる。
- **回避法**:
  - タップ時の単発ジャンプにはブラウザ標準の `behavior: "smooth"` を使いつつ、ドラッグ追従操作には `requestAnimationFrame` + 線形補間（lerp: `current + (target - current) * factor`、減速カーブ）による自前スムーススクロールを採用する。
  - ドラッグ中はターゲット座標を上書き更新するだけに留め、1つの rAF ループで現在位置をターゲットへ追従させることで、WebKit ネイティブ smooth のキューイング暴走を回避しながら滑らかな追従を実現する。

---

### iOS Safari / PWA におけるタッチドラッグ中の `:active` 擬似クラス残留と WebKit タップハイライト

- **問題**:
  - iOS Safari / PWA では、タッチ開始（`touchstart`）した要素に付与された CSS `:active` 疑似クラス（例: Tailwind の `active:bg-orange-500/25`）やデフォルトのタップハイライト枠が、指をドラッグして他要素上へ移動してもタッチ終了（`touchend`）まで解除されない。
  - これにより、インデックススクロールバー等で「最初に触れたボタン」と「現在指がいるボタン（ドラッグ追従）」の双方が同時に光ってしまい、視覚的混乱を招く。
- **回避法**:
  - ドラッグ追従する連続要素群では `:active` 疑似クラスによるハイライト装飾を行わず、JavaScript 側の追従状態（`activeKey === key`）のみで背景色・文字色を排他的に制御する。
  - また、WebKit 固有のタップ時のグレー枠を消去するために対象ボタンへ `-webkit-tap-highlight-color: transparent` を付与し、タッチスクロールとの衝突を防ぐために `touch-action: none` を指定する。

---

### React Hooks のトップレベル呼び出しルールと権限制限セクションの安全なモック分離

- **問題**:
  - 管理者専用機能など特定の権限や条件でのみ表示したいセクションにおいて、コンポーネント冒頭で `if (!isAdmin) return <AdminRestrictedSection />` のように早期リターンしてしまうと、その直下に記述されている `useState`, `useMutation`, `useQuery` 等のフック呼び出しが条件付き実行となり、React の「Rules of Hooks（フックをループや条件分岐の内部で呼んではならない）」に違反する。
  - これにより Biome の `lint/correctness/useHookAtTopLevel` エラーが発生するだけでなく、権限切り替え時等にフックの呼び出し順序が崩れて状態不整合・クラッシュの原因となる。
  - かといって全フックを実行した後に `if (!isAdmin)` で表示だけ切り替えると、一般メンバーの端末上で不要な Convex Query やフックが常時起動・購読されてしまい、パフォーマンス低下やセキュリティ・認可エラーのリスクを招く。
- **回避法**:
  - **ラッパーとコンテンツの分離**: フック群を持つ実機能コンポーネント（`*Content`）と、フックを持たない外側ラッパーコンポーネントを明確に分離する。
  - **排他的マウント**: 外側のラッパー側で `isAdmin` を判定し、非管理者時には外形のみを模した静的スケルトン（`AdminRestrictedSection`）のみを返し、管理者時のみ `*Content` をマウントする。
  - これにより、React Hooks のルールを厳格に遵守しつつ、一般メンバー端末では実フックやクエリが一切起動しないクリーンで安全な権限分離が実現できる。

---

### jsdom 環境における Radix UI（shadcn）DropdownMenu / Popover の展開トリガー

- **問題**: `@testing-library/react` を用いた jsdom 環境の単体テストで、`<DropdownMenuTrigger>` に対して `fireEvent.click(trigger)` を実行してもメニューコンテンツが描画されない（Radix UI が PointerEvent などのポインタイベントに依存しており、jsdom の合成イベント差異によって開閉ステートが切り替わらない場合がある）。
- **回避法**: `fireEvent.keyDown(trigger, { key: "Enter" })` または `{ key: " " }` を送信することで、キーボードアクセシビリティ仕様に則り安全かつ確実にドロップダウンを展開できる。

---

### 日本語 IME 変換中のデバウンス検索誤発火

- **問題**: 検索入力欄に `onChange` + `setTimeout` によるデバウンス検索を導入した際、日本語 IME 入力中の変換途中の未確定文字列（ひらがな等）でデバウンスタイマーが発火し、URL遷移や検索クエリが先行実行されて変換候補が確定・キャンセルされてしまう UX 破綻が起きる。
- **回避法**: `onCompositionStart` で `setIsComposing(true)`、`onCompositionEnd` で `setIsComposing(false)` を呼び、変換中はタイマーをクリアして保留する。デバウンス用 `useEffect` の依存配列に `isComposing` を含め、変換確定後に検索を再開する。

---

### jsdom 環境における `HTMLElement.prototype.scrollTo` の未定義とモーダル初期化

- **問題**:
  - ダイアログや長大モーダルのオープン時・ステップ切り替え時に、前回のスクロール位置をリセットするために `contentRef.current.scrollTo({ top: 0, behavior: "instant" })` を直接実行すると、ブラウザ上では正常に動作するが、jsdom / Vitest を用いた単体テスト環境で `TypeError: contentRef.current.scrollTo is not a function` 例外が発生してテストがクラッシュする。
  - jsdom は `window.scrollTo` はモック可能だが、汎用 `HTMLElement` のプロトタイプには `scrollTo` を実装していない場合がある。
- **回避法**:
  - 要素のスクロールリセットを行う際は、必ずオプショナルチェーンを用いて安全に呼び出す：

    ```ts
    contentRef.current?.scrollTo?.({ top: 0, behavior: "instant" });
    ```
  - これにより、ブラウザ上では瞬時に先頭スクロール復元が実行され、jsdom / 単体テスト環境でもフォールバックしてクラッシュを完全に回避できる。

---

### オンボーディングガイドのURLクエリ即時消費による二重起動ループ防止

- **問題**:
  - 使い方ページ等から `?onboarding=guide` クエリ付きでダッシュボードへ遷移し、ツアーを起動する設計において、クエリ検知後に即座に URL からクエリを削除（消費）しないと、ツアー終了・ステップ進行時の再レンダリングや依存配列発火で再び `onboarding=guide` が検知され、ツアーが無限に再起動・ループする。
- **回避法**:
  - `useOnboarding` の `resumeFromQuery("guide")` 内で、クエリを検知してツアー起動を判定した直後に `clearOnboardingQuery()` を呼び、URLクエリを即時クリア（消費済み化）する。

---

### レコード閲覧画面マウント時のドラフト復号・自動アンロック誤トリガー防止（閲覧モードと編集モードの分離）

- **問題**:
  - レコードの編集途中で未保存ドラフト（`localStorage` に `poohma_draft_record_${id}`）が残っている状態で、ダッシュボード等からレコード詳細（閲覧画面）へアクセスすると、閲覧画面に入った瞬間にドラフト復号のためのパスコードロック解除ダイアログ（`requireUnlock`）が誤発火してしまう。
  - さらにパスコードが解除されると、自動的に編集モードへ突入して閲覧画面が表示されない。
- **原因**:
  - 詳細画面コンポーネントのトップレベルで `useRecordForm` が無条件にマウントされており、`useRecordForm` の初期化 `useEffect` が「未保存ドラフトが存在する」という条件だけで即座に `requireUnlock()` を呼び出していたため。
- **回避法**:
  - `useRecordForm` に `autoUnlock?: boolean`（デフォルト `true`）オプションを設け、詳細画面では `autoUnlock: isEditing` を渡す。
  - 閲覧中（`isEditing === false`）は、未保存ドラフトが存在しても自動アンロック・ドラフト復元・Auto-Save を一切スキップする。
  - 閲覧画面フッター等では平文メタデータから `hasRecordDraft` を判定し、ドラフトがある場合のみ「下書きを破棄」「下書きを編集」ボタンを表示して、ユーザーが明示的に編集アクションを起こした時だけパスコード解除を要求する。

---

### UI文言変更時におけるコンポーネント単体テスト（Testing Library）と仕様書の同期漏れ

- **問題 (Problem)**:
  UI の表記統一（例: `FaceID` → `Face ID`）を行った際、Playwright によるブラウザ E2E テストのみを実行して合格を確認し、Testing Library でボタン名やアクセシブルネーム（`getByRole("button", { name: /.../ })`）を直接アサートしているユニットテスト（`PasscodeProvider.spec.tsx`）が失敗することを見落としてしまう。また、要件定義書（`requirements.md`）等の仕様書に画面文言が引用されている場合の同期も漏れやすい。
- **原因 (Root Cause)**:
  Playwright の E2E テストは画面全体のフローやユーザーシナリオを検証するのに対し、Testing Library によるコンポーネントテストはアクセシブルネームやラベルの文言を正規表現で厳格に検証しているため。
- **誤ったアプローチ (Anti-Pattern)**:
  「UI文言を少し直しただけだから影響は軽微」と判断し、変更対象コンポーネントのユニットテスト（`*.spec.tsx`）の実行をスキップして完了報告してしまう。
- **正しいアプローチ (Correct Pattern)**:
  1. UI のボタン・ラベル・トースト文言を変更した際は、必ず変更対象コンポーネントの単体テスト（`pnpm -F @poohma/web exec vitest run <spec>`）を実行し、セレクタの同期漏れがないか確認する。
  2. `pnpm check:doc-sync` で変更パスに対応する仕様書の差分有無を確認する。このコマンドは仕様書本文の文言照合までは行わないため、画面文言の引用有無は変更後のキーワードで仕様書（`.docs/requirements.md`, `.docs/features.md` 等）を別途 grep 検索し、必要に応じて同期する。
- **再発防止 (Prevention)**:
  UI文言改修時はコミット前に該当コンポーネントの単体テストを実行すること。また、セルフレビューで「変更した文言をテストや仕様書が直接参照していないか」を grep で確認する。
- **関連実装 (Related Code References)**:
  - `apps/web/src/components/PasscodeProvider.tsx`
  - `apps/web/tests/PasscodeProvider.spec.tsx`
  - `.docs/requirements.md`
  - `.docs/features.md`

---

### ドキュメント・UIにおける対象読者（AI／人間／コンシューマ）に応じた文体・構造の棲み分け

- **問題 (Problem)**:
  静的リントツール（yomiyasu 等）の点数を上げようとするあまり、AI エージェント用の定義ファイルを人間向けに過剰平文化して AI のルール解読精度を落としたり、コンシューマ向け UI の親しみやすい口語表現（「保存しなくてOK」等）を業務ツールのように硬直化させてしまう。
- **原因 (Root Cause)**:
  ドキュメントやテキストの「対象読者（人間開発者、AI エージェント、アプリのエンドユーザー）」の目的分離を定義せずに、単一のリント基準を一律機械的に適用しようとしたこと。
- **誤ったアプローチ (Anti-Pattern)**:
  リントツールのスコア向上のみを目的に、コンシューマアプリの UX 意図（やわらかい口語表現）を無視して「保存は不要」「取り込み後の動作」等の BtoB 調に硬直化させたり、AI 向けの構造化構文（`- **ルール**:`）を平文化してしまう。
- **正しいアプローチ (Correct Pattern)**:
  対象読者ごとに優先順位を明確に分担・合意する：
  1. **`.ai/` および `GEMINI.md`**: AI エージェントの正確なルール解読・チェックリスト性を最優先。構造化コロンや箇条書き構造を維持する。
  2. **`.docs/`**: 人間開発者の可読性を最優先。GitHub 表示崩れ（記号境界の太字 `**`）の解消、160字超の複文分割、直訳調コロンの平文化を行う。
  3. **UI / コンシューマ向け表現**: 家族向けアプリの親しみやすさ・直感性を尊重。「保存しなくてOK」「あなたが決めたヒントだけ」等の口語表現は意図して残し、同一セクション内での文末の混在（体言止め統一など）のみを整える。
- **再発防止 (Prevention)**:
  テキスト校正を行う前に、対象ファイルが「誰に向けたテキストか（AI / 開発者 / 家族ユーザー）」を特定し、機械的リントのスコア数値にとらわれず UX 意図やエージェント解読性を最優先する。
- **関連実装 (Related Code References)**:
  - `apps/web/src/routes/(public)/index.tsx`
  - `apps/web/src/routes/(public)/usage.tsx`
  - `.docs/features.md`
  - `.docs/code-design.md`
  - `GEMINI.md`

---

### 自前 rAF スムーズスクロールにおける丸め停滞・先行発火競合とスクロール固定防止

- **問題 (Problem)**:
  五十音インデックススクロールバー等で、ボタンを単発タップした際に画面のスクロール位置が特定座標で固定（ロック）され、手動スクロールしようとしても引き戻されて画面がフリーズしたように見える場合がある。特に iOS Safari / PWA 環境等で顕著に発生する。
- **原因 (Root Cause)**:
  1. `touchstart` / `pointerdown` 時点でドラッグ用アニメーション（`useNativeSmooth = false` の rAF lerp）を先行発火させており、後続の `click` が余白タップやタッチジェスチャー判定で発火しなかった場合に rAF が放置される。
  2. rAF lerp アニメーション（残り距離の18%移動）が目標まであと数ピクセルの段階で微小ステップ（1px未満）になり、ブラウザのスクロール位置の丸めや上限到達によって `window.scrollY` が変化しなくなっても、終了条件（`Math.abs(diff) < 1`）を満たせず rAF ループが無限継続する。
  3. rAF ループ中にユーザーが画面をスクロールしようとしても、外部操作検知・キャンセル処理がないため、毎フレーム `window.scrollTo` が呼ばれ目標値へ引き戻し続ける。
- **誤ったアプローチ (Anti-Pattern)**:
  - 単発タップ時も無条件にドラッグ用 rAF を走らせ、`click` イベントの `cancelSmoothScroll` に依存する。
  - rAF ループにタイムアウトや進行停止検知を設けず、理論上の収束（`Math.abs(diff) < 1`）のみを信じる。
- **正しいアプローチ (Correct Pattern)**:
  1. **タップとドラッグの厳格分離**: タッチ・ポインタ開始時は触れたキーのバブル表示のみ行い、一定距離（6px等）移動して初めてドラッグ用 rAF スクロールを開始する。単発タップ時はボタンの `onClick`（ネイティブ smooth）に任せる。
  2. **最小ステップ保証**: `Math.sign(diff) * Math.max(1, Math.abs(diff * 0.18))` で最低 1px の移動を保証し、丸めによる極小前進スタックを防ぐ。
  3. **進行停止（スタック）検知 & 時間上限**: 前フレームから位置が変わらない状態が連続3フレーム発生した場合は即座に目標値にスナップして終了。また 800ms の時間上限を設ける。
  4. **外部操作による即時割り込みキャンセル**: アニメーション中に `wheel` や画面外 `touchmove` を検知した場合は直ちに `cancelSmoothScroll()` を呼び、ユーザー操作を最優先する。
- **再発防止 (Prevention)**:
  自前 rAF スクロールや追従アニメーションを実装する際は、「有限時間での確実な停止保証（タイムアウト・進行停止検知・最小移動量）」「外部ユーザー操作による即時キャンセル」「タップとドラッグの入力分離」の 3 重ガードを設計段階から組み込む。
- **関連実装 (Related Code References)**:
  - `apps/web/src/components/IndexScrollBar.tsx`
  - `apps/web/tests/IndexScrollBar.spec.tsx`
  - `.docs/code-design.md`

---

### ワンタイム nonce / 外部連携完了画面における再アクセス・リロード時の例外エラー防止

- **問題 (Problem)**:
  拡張機能連携やワンタイム招待リンクなど、1度きりの nonce / トークンを消費して認証を行う画面において、連携成功後にユーザーがページをリロードしたり、ブラウザの「戻る」「進む」で再訪した場合、サーバー側では nonce が既に消費・削除されているため、「無効な nonce です」等の内部例外エラーや失敗トーストが露出してしまう。
- **原因 (Root Cause)**:
  ワンタイムトークンのライフサイクル（サーバー側の Single-Use 原則）と、ブラウザのナビゲーション・リロードによる再実行（冪等性のない操作の再試行）の不整合。
- **誤ったアプローチ (Anti-Pattern)**:
  - サーバー側のエラーレスポンスを生でキャッチしてトーストに垂れ流す（CWE-209、不親切な UX）。
  - クライアント側で状態を一切覚えず、URL に残った nonce で愚直に再通信を行い毎回エラーにする。
- **正しいアプローチ (Correct Pattern)**:
  1. **クライアントでの消費記録**: 連携 Mutation 成功時に、`sessionStorage` や `localStorage` に対象 nonce を消費済みとして記録する。
  2. **先行クライアント判定**: 画面マウント時にストレージを確認し、すでに消費済みであればバックエンド通信を行わず即座に `status: "used"` 状態へ移行する。
  3. **親切で安全なガイダンス UI**: エラー扱いではなく、「この認証リンクは既に使用されています。拡張機能側のログイン状態をご確認ください」という安心感のあるメッセージと、トップページやダッシュボードへ戻るボタンを表示する。
- **再発防止 (Prevention)**:
  ワンタイムトークンや nonce を扱う画面では、初回消費後の「リロード・再訪問・ブラウザバック」のジャーニーを必ず考慮し、使用済み状態をエラーではなく正常な案内フローとしてハンドリングする。
- **関連実装 (Related Code References)**:
  - `apps/web/src/routes/(public)/auth.extension-sync.tsx`
  - `packages/backend/convex/extensionAuth.ts`
  - `.docs/features.md`

---

### Chrome 拡張機能（Side Panel / Popup）と Web アプリケーションのデザイン・機能調和

- **問題 (Problem)**:
  拡張機能プロジェクト（WXT/Tailwind）に Shadcn を初期セットアップした際、Shadcn デフォルトの丸みを帯びたトークン（`--radius: 0.625rem` / 10px）や物理 CSS ボーダー（`border border-border`）、無彩色ダークパレットがそのまま適用され、Web アプリ（Vercel Geist 哲学の 6px 角丸、`shadow-border`、青黒ダークモード、Geist タイポグラフィ）と世界観が乖離してしまう。また、手動ロックボタンなどの不要な操作を安易に配置して画面を煩雑にしてしまう。
- **原因 (Root Cause)**:
  マルチパッケージ環境において、Web アプリの CSS トークンや UX 設計指針（無操作オートロックによる自律防衛）を拡張機能側に正確に同期せず、フレームワーク初期値を漫然と放置したこと。
- **誤ったアプローチ (Anti-Pattern)**:
  - 拡張機能側を「簡易ツール」と割り切り、角丸や影、ダークモード色相の不一致を放置する。
  - Web 側にある「無操作オートロック（Inactivity Lock）」を省き、代わりに画面上に手動ロックボタンを置いてユーザーに手動操作を強要する。
- **正しいアプローチ (Correct Pattern)**:
  1. **デザインシステム・トークンの完全同期**:
     - `--radius: 6px`、`.shadow-border`（`box-shadow: 0px 0px 0px 1px rgba(0, 0, 0, 0.08)`）、Web と同一のダークモード OKLCH パレット（`oklch(0.12 0.005 285.823)`）を `apps/extension/styles/globals.css` に移植。
  2. **OS デバイス設定への自動追従 ＆ Web 同期**:
     - `window.matchMedia("(prefers-color-scheme: dark)")` により OS のライト/ダーク切り替えにリアルタイム連動させ、Web 連携時に受け渡されたテーマ設定も反映。
  3. **自律無操作オートロックによる手動ロックボタン撤廃**:
     - ユーザー操作（キー、マウス、スクロール）およびタブ/パネル非表示復帰を監視し、5分無操作で自律的に MasterKey を破棄。不要な手動ロックボタンを画面から撤廃して UI をクリーン化。
  4. **共通アセットの利用**:
     - 公式アセット（`poohma_icon.png`、各種解像度 PNG、favicon）を `apps/extension/public` に配備し、統一利用する。
- **再発防止 (Prevention)**:
  拡張機能やサブアプリを開発する際は、デザインシステム（トークン・角丸・影・タイポグラフィ）および主要な安全機構（オートロック等）を親アプリと揃える監査・Doc-Sync チェックを必須化する。
- **関連実装 (Related Code References)**:
  - `apps/extension/styles/globals.css`
  - `apps/extension/lib/useTheme.ts`
  - `apps/extension/lib/useInactivityLock.ts`
  - `apps/extension/entrypoints/sidepanel/App.tsx`
  - `.docs/DESIGN.md`

---

### 拡張機能認証同期における試行タイマー・リスナーの二重発火防止と世代管理による Race Condition 遮断

- **問題 (Problem)**:
  1. Web アプリの認証連携画面（`auth.extension-sync`）において、8 秒後に再試行ボタンが押された際、1 回目の 10 秒タイムアウト（`ackTimeoutTimer`）、再送インターバル（`retryTimer`）、および `handleAck` メッセージリスナーが解除されていないと、2 回目の処理中に 1 回目のタイムアウトが発火し、`setStatus("error")` で進行中・成功済みのステートを誤って上書き破壊してしまう。また画面離脱時にもリスナーやタイマーがリークする。
  2. 拡張機能側（`App.tsx`）において、サインアウトやアカウント切り替えを行った直後に、非同期で遅れて完了したストレージ読み取り（`getAuthStorage`）が古い認証情報を state（`currentUser`, `accounts` 等）にセットしてしまい、ゾンビ状態が復活する。
  3. 拡張機能側から Web 連携を開始した際、ユーザーが連携用タブを閉じたり Web 側で処理が中断された場合、拡張機能が「連携タブを確認中...」のままフリーズし、古い `pendingSyncNonce` が残存して再試行できなくなる。
- **原因 (Root Cause)**:
  非同期処理のライフサイクル、再試行時のクリーンアップ責務、および複数世代にまたがる状態更新の競合（Race condition）に対するガードが欠如していたこと。
- **誤ったアプローチ (Anti-Pattern)**:
  - 単に `retryAttempt` カウンタを増やすだけで、古いタイマーやイベントリスナーの片付けを放置する。
  - サインアウト処理で state を初期化しても、並行して走っていた過去の `refreshState` が古い storage データをそのまま上書き適用することを許容する。
  - 連携開始後にタイムアウトもキャンセル手段も用意せず、外部依存（連携タブの完了）を無限に待機し続ける。
- **正しいアプローチ (Correct Pattern)**:
  1. **試行クリーンアップの Ref 管理（`attemptCleanupRef`）**:
     `auth.extension-sync.tsx` において、`attemptCleanupRef` にタイマー解除（`clearInterval`, `clearTimeout`）、リスナー解除（`removeEventListener`）、および古い試行の無効化フラグ（`acknowledged = true`）をまとめた関数を保持し、再試行時（`handleRetry`）およびアンマウント時に確実に実行する。
  2. **ストレージ読み取りの世代整合性チェック（Generation Ref）**:
     `App.tsx` の `refreshState` において、読み取り開始時の `accountGenerationRef.current` を記録し、`await getAuthStorage()` の完了直後に世代が一致しているか検証する。一致しない場合は state の更新を行わずに直ちに終了する。
  3. **自律タイムアウト（60秒）と手動キャンセルボタンの提供**:
     `handleStartLogin` 開始時に 60 秒の自律タイマーを設け、時間経過または手動「連携をキャンセル」クリックによって `pendingSyncNonce` を消去し、待機状態を解除して即座に再試行可能に戻す。
- **関連実装 (Related Code References)**:
  - `apps/web/src/routes/(public)/auth.extension-sync.tsx`
  - `apps/extension/entrypoints/sidepanel/App.tsx`
  - `apps/extension/lib/auth.ts`
  - `.docs/features.md`

---

### Chrome 拡張 Background での送信元コンテキスト検証時における `sender.tab?.url` 欠落問題と `sender.url` フォールバック

- **問題 (Problem)**:
  Content Script から `chrome.runtime.sendMessage` で送信されたメッセージを Background Service Worker で受信・検証する際、`const senderUrl = sender.tab?.url;` としていると、タブのロード状態や permissions 構成によって `sender.tab?.url` が `undefined` となり、送信元ドメイン・パス検証（`isTrustedPoohmaOrigin`）に到達する前に `Untrusted sender context` として即座にリクエストが拒否されてしまう。
- **原因 (Root Cause)**:
  Chrome 拡張（Manifest V3）の仕様上、Content Script からのメッセージ送信時、`sender.tab` オブジェクト自体は存在しても、タブの権限スコープやナビゲーション途中のタイミングによって `sender.tab.url` が空になる場合がある。`runtime.MessageSender` の `sender.url` は optional であり、存在する場合は送信元のページまたはフレームの URL を表す。iframe からの送信では、親ページではなく送信元 iframe の URL になる。
- **誤ったアプローチ (Anti-Pattern)**:
  `sender.tab?.url` のみを参照し、それが存在しない場合に即座に拒否・例外スローする。
- **正しいアプローチ (Correct Pattern)**:
  `const senderUrl = sender.tab?.url || sender.url;` とし、`sender.tab?.url` が取得できない場合は、`sender.url` が存在するときのみフォールバックとして利用する。両方が欠落している場合は `Untrusted sender context` として要求を拒否する。URL が取得できた場合のみ `new URL(senderUrl)` により `isTrustedPoohmaOrigin(parsed.origin)` および期待するパス（`/auth/extension-sync` 等）の一致検証を実施する。
- **関連実装 (Related Code References)**:
  - `apps/extension/entrypoints/background.ts`
  - `apps/extension/lib/url.ts`

---

### TanStack Start (React 19 / SSR) における @dnd-kit 導入時の注意点（ハイドレーション・誤操作・スクロール干渉）

- **問題 (Problem)**:
  - TanStack Start (SSR) 環境で `@dnd-kit` を導入した際、サーバーとクライアント間で自動生成されるアクセシビリティ ID（`aria-describedby` 等）が一致せずハイドレーション警告（`Prop id did not match`）が発生する。
  - 通常のクリックやタップ時にも意図せずドラッグ判定が発火してフォーム入力やボタン操作が誤爆する。
  - スマホ等でドラッグハンドル付近をスクロールしようとした際にブラウザのネイティブ縦スクロールと競合し、画面がガタつく。
  - 要素の移動アニメーションに `CSS.Transform` を使用すると、ドラッグ中に要素が拡大縮小されたり歪む現象が発生する。
  - `UniqueIdentifier` に `undefined` や非一意なキーが渡ると DndContext 内部でエラーが発生する。
- **原因 (Root Cause)**:
  - `@dnd-kit` のデフォルト ID 生成がクライアント側の乱数/カウンタに依存していること。
  - デフォルトの `PointerSensor` は 0px 移動（クリックした瞬間）からドラッグを開始するため、通常のクリック・タップとの境界がないこと。
  - タッチイベントがブラウザのスクロールアクションと競合すること。
  - `CSS.Transform.toString(transform)` は `scale` 変形なども適用するため、リスト項目の並び替えでは親や子の寸法比率によって意図しない歪みが生じること。
- **誤ったアプローチ (Anti-Pattern)**:
  - `suppressHydrationWarning` で警告を握りつぶす。
  - クリック誤爆対策を自前の `isDragging` フラグや複雑なタイマーで実装する。
  - `CSS.Transform` をそのまま使い続ける。
- **正しいアプローチ (Correct Pattern)**:
  1. **固定 ID 指定**: `React.useId()` を使用し、`<DndContext id={dndId}>` を明示的に指定して SSR ハイドレーションを保護する。
  2. **移動閾値（Constraint）の設定**: `useSensor(PointerSensor, { activationConstraint: { distance: 5 } })` を指定し、5px 以上移動して初めてドラッグを開始させる（クリックやタップの誤爆を防止）。
  3. **モバイル縦スクロール保護**: ドラッグハンドル要素に `touch-action: none`（Tailwind の `touch-none`）を付与し、ハンドル操作時のみブラウザスクロールを抑制する。カード全体ではなく専用ハンドル（GripVertical 等）に限定する。
  4. **Translate への限定**: スタイル適用には `CSS.Transform` ではなく `CSS.Translate.toString(transform)` を採用し、拡縮変形による要素サイズの歪みを防ぐ。
  5. **確定 ID の保証**: `UniqueIdentifier` には `cred.id ?? `cred-${index}`` のようにフォールバックを設け、`undefined` を渡さない。
- **再発防止 (Prevention)**:
  - ドラッグ＆ドロップ UI を追加する際は、SSR 環境でのハイドレーション、タッチデバイスでのスクロール競合、クリック誤爆防止の 3 点を必ずチェックリストとして設計に組み込む。
- **関連実装 (Related Code References)**:
  - `apps/web/src/components/records/RecordForm.tsx`
  - `apps/web/src/components/records/CredentialFieldsCard.tsx`
  - `apps/web/src/hooks/useRecordForm.ts`

---

### TanStack Router の URL Search Params デシリアライズと Zod スキーマの数値不整合

- **問題 (Problem)**:
  - 外部（ブラウザ拡張機能等）から `/records/new?loginId=1&accountId=123` のように連携した際、TanStack Router が画面初期表示時に `Expected string, received number`（「文字列を期待していた」等）のバリデーションエラーをスローし、画面全体がクラッシュ・エラー画面となる。
- **原因 (Root Cause)**:
  - TanStack Router のデフォルト search parser はクエリパラメータの値が数値文字列（例: `loginId=1`）の場合、JSON.parse ライクに自動で JavaScript の `number` 型へデシリアライズする。
  - ルートの `validateSearch` スキーマで `z.string().optional()` を定義していると、Zod バリデーションで型不一致となる。
- **誤ったアプローチ (Anti-Pattern)**:
  - 呼び出し元（拡張機能等）側でクエリ文字列を無理やり加工して回避しようとする。
- **正しいアプローチ (Correct Pattern)**:
  - ルートの URL 検索パラメータスキーマには `z.coerce.string().optional()` を使用し、数値としてデシリアライズされた場合でも文字列型へ自動変換（coerce）して安全に受理する。
- **関連実装 (Related Code References)**:
  - `apps/web/src/routes/(app)/records/new.tsx`
  - `apps/web/tests/useRecordForm.spec.tsx`

---

### 拡張機能のフォーム解析における hidden/checkbox 誤検知と自アプリ除外

- **問題 (Problem)**:
  - ゲオオンライン等のログインフォームで、拡張機能の保存サジェストが本命のログインIDではなく `loginId="1"` を抽出してしまう。
  - PoohMa Web 本体（`poohma.ciderlabs.link`）の家族パスコード入力欄に拡張機能が反応し、「PoohMa に登録しますか？」と自爆サジェストを表示してしまう。
- **原因 (Root Cause)**:
  - 多くのWebサイトのログインフォームには、DOM 先頭に `<input type="hidden" name="login_type" value="1">` や、自動ログインチェックボックス `<input type="checkbox" name="login_hold" value="1">` が存在し、属性値として固定値 `"1"` を保持している。
  - 単純な `input[name*="login" i]` セレクタでは、本命のテキスト入力欄（`login_id` 等）より前にこれらがマッチして `"1"` が抽出されてしまう。
  - 自社アプリ（PoohMa）オリジンのガードがなく、パスコード入力欄（`type="password"`）の存在に反応してしまう。
- **正しいアプローチ (Correct Pattern)**:
  - `type` ホワイトリスト判定（`text`, `email`, `tel`, `url` のみ許可）をハードゲートとして設け、`hidden`, `checkbox`, `radio`, `password` 等を完全遮断する。
  - Web標準規格、セマンティクス、日本語UI（プレースホルダー）、パスワード欄直前配置、ユーザー直前操作（`activeInput`）を組み合わせた多層スコアリング方式で本命のログインID欄を柔軟かつ高精度に抽出する。
  - `isTrustedPoohmaOrigin(window.location.origin)`（`poohma.ciderlabs.link` およびサブドメイン、ローカル環境）により、自アプリでは保存サジェスト判定・バナー表示を完全無効化する。
- **関連実装 (Related Code References)**:
  - `apps/extension/lib/form-detection.ts`
  - `apps/extension/entrypoints/content.ts`
  - `apps/extension/lib/url.ts`
  - `apps/extension/tests/form-detection.spec.ts`

---

### 拡張機能 URL 照合における非対称スキーム安全性と PSL 境界内サブドメイン ID 入力設計

- **問題 (Problem)**:
  - 一覧・バッジ抽出（`rankRecordUrl`）では `www.` 吸収や同一 eTLD+1 のサブドメイン一致が効いているにもかかわらず、ログイン ID 自動入力判定（`matchRecordUrl` / `isEligibleForIdFill`）が生の `url.origin` 完全一致（`"exact"` のみ）に制限されていると、`https://www.example.com` ⇔ `https://example.com` や `https://google.com` ⇔ `https://accounts.google.com` のような定番ログイン導線で「候補は出るのに『入力』ボタンが拒否される」UX 破綻が生じる。
  - また、スキーム比較を単純な `pageProto !== recordProto` とすると、旧登録の `http://example.com` が HSTS 後の `https://example.com` サイトで 0 件になる一方、逆に `https://` 登録を `http://` サイトへ許可すると SSL Stripping / MITM による平文通信への ID 漏洩リスクが生じる。
  - さらに、ドメイン名の一部一致を安易に eTLD+1 外（別 TLD や部分文字列一致）へ広げると、攻撃者が取得した類似ドメインへ拡張機能が反応してしまい、家族・シニア層のフィッシング誤認を招く。
- **正しいアプローチ (Correct Pattern)**:
  1. **非対称スキーム互換判定（`isCompatibleProtocol`）**: 同一スキームおよび **保存 `http:` → 閲覧 `https:` のセキュア昇格のみ許可** し、逆の **保存 `https:` → 閲覧 `http:` ダウングレードは厳格遮断** する。
  2. **正規化統一と PSL 境界内の自動入力許可**: `matchRecordUrl` で先頭 `www.` を吸収したホスト一致かつポート一致（標準ポート空文字含む）を `"exact"`、同一 eTLD+1（`tldts` の `allowPrivateDomains: true` で共有ホスティングの別テナントを分離済み）を `"related"` とし、Zero DOM Pollution（ユーザー明示押下・ログイン ID のみ入力）の前提のもと `isEligibleForIdFill` で `"exact"` と `"related"` を許可する。
  3. **UI の透明性と誤操作防止**: Side Panel で Tier 2 / Tier 3 一致時は「関連ドメイン」バッジと登録ホスト名を表示し、閲覧中サイトと非互換（`none`）なカードでは「入力」ボタンを `disabled` にして押下前に入力不可を伝える。
  4. **eTLD+1 外のあいまい一致・安易な複数 URL 導入の見送り判断**: eTLD+1 を跨ぐ自動一致は所有権境界を破るため採用しない。また、1 レコード複数 URL 対応は DB・Web UI・CSV・下書き全体への波及とパスワード使い回し助長懸念があるため、同一ドメイン系サブドメインの課題解消にはまず拡張機能の照合適正化で対応する（KISS 原則）。
- **関連実装 (Related Code References)**:
  - `packages/shared/src/utils/url-matcher.ts`
  - `packages/shared/tests/url-matcher.spec.ts`
  - `apps/extension/entrypoints/sidepanel/App.tsx`
  - `apps/extension/entrypoints/content.ts`
  - `apps/extension/tests/url-matching.spec.ts`
