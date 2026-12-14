# Pitfalls: フロントエンド・React・UI & TypeScript

Web / Admin フロントエンド（React 19, TanStack Start/Router, Tailwind CSS v4, TypeScript）実装時の落とし穴。

### カスタムフック返却オブジェクト全体の `useEffect` 依存配列指定

- **NG**: `useEffect(..., [..., form])` のように毎レンダー新規生成されるフック返却オブジェクト全体を依存配列に入れ、非同期処理（復号・ドラフト復元）の途中で cleanup（`isCancelled = true`）を発火させる。
- **OK**: 必要なプロパティ・`useCallback` 安定関数のみを destructure して依存配列に渡す。

### 非同期メタデータ取得（OGP等）のレースコンディション

- **NG**: URL 変更・クリア後も進行中 OGP Promise の結果を無条件適用し、別 URL のレコードに古い OGP 情報を混入させる。
- **OK**: 単調増加 `reqIdRef`＋開始時 URL と現在値の一致検証を行い、URL 変更時は進行中リクエストとメタデータを即時無効化・クリアする。

### 動的 `import()` を含む送信ハンドラでの二重送信

- **NG**: 動的 `import()` やバリデーションの後に `setIsLoading(true)` を置き、連打で Mutation を二重発行する。
- **OK**: ハンドラ冒頭で `if (isLoading) return; setIsLoading(true);` を実行し、全体を `try ... finally` で囲む。

### 入力プレビューと送信処理での正規化（`trim`）不一致

- **NG**: プレビュー照会側だけ `input.trim()` し、最終送信ハンドラで生値を送る。
- **OK**: プレビュー・送信双方（および関数境界の末端）で `trim()` 等の正規化を統一する。

### URL パラメータによるアカウント初期選択と暗号鍵の乖離（SSoT）

- **NG**: `?accountId=A` で開いた後、画面上でアカウント B に切り替えたのに保存先だけ URL の `targetAccountId` を優先し、B の鍵で暗号化したデータを A へ保存して復号不能にする。
- **OK**: URL の `accountId` は初回マウント時の `switchAccount` トリガーのみに使い、保存先は暗号鍵コンテキストと同一の `activeAccountId` に統一。初期解決完了まで送信・`autoUnlock` を待機し、対象不存在時はエラー表示して明示承認までブロックする。
- **参照**: `apps/web/src/routes/(app)/records/new.tsx`

### React Hooks の条件付き実行と権限セクションの分離

- **NG**: コンポーネント冒頭で `if (!isAdmin) return <Skeleton />` の後にフックを呼ぶ（Rules of Hooks 違反）、または非管理者でも全クエリを常時購読させる。
- **OK**: フックを持たない外側ラッパーで `isAdmin` を判定し、管理者時のみ実機能 `*Content` を排他マウントする。

### 破壊的操作ダイアログの状態管理と二重トースト防止

- **NG**: `AlertDialogAction` で `preventDefault()` 後に open state / 確認入力を閉じ忘れ、また Provider 側と重複して完了トーストを出す。
- **OK**: 明示的 open state で成功時に確実に閉じて入力クリアし、下層 Provider のトースト有無を確認して重複通知を防ぐ。

### レコード閲覧画面マウント時のドラフト自動アンロック誤発火

- **NG**: 詳細画面で `useRecordForm` を無条件に `autoUnlock: true` でマウントし、閲覧目的なのに未保存ドラフト検知で即パスコードモーダルを開いて編集モードへ強制遷移する。
- **OK**: `autoUnlock: isEditing` を渡し、閲覧時は平文メタデータで `hasRecordDraft` のみ判定して「下書きを編集/破棄」ボタンを表示する。

### オンボーディング・ガイドツアー（Driver.js）の制御の罠

- **NG**: `allowClose: true` での背景誤クリック離脱、UI 操作必須ステップでの「次へ」表示、`popover.nextButton.addEventListener`（Driver.js キャプチャフェーズで握りつぶされる）、単一ステップでの `isLastStep()` 完了誤認、明示クエリ復帰時の `needsOnboarding` ガードによる再開拒絶、URL クエリ（`?onboarding=guide`）未消費による無限ループ、スキップ直後のキャッシュ遅延によるモーダル再発火。
- **OK**: (1) `allowClose: false`、(2) 必須操作ステップは `showButtons: ["previous", "close"]`、(3) 公式コールバック（`onDoneClick`/`onPrevClick`/`onCloseClick`）使用、(4) 単一ステップのサブアクション化は `onPopoverRender` で `disabled` 解除・完了判定は明示フラグのみ、(5) クエリ検知直後に `clearOnboardingQuery()`、(6) 自動起動はローカル `phase === "completed"` を SSoT として即時抑止するが、`?onboarding=part2` / `modal` 等の明示クエリ復帰時は未完了フラグ（`needsOnboarding`）でブロックせず起動する。

### ワンタイム nonce 画面のリロード・ブラウザバック時のエラー露出

- **NG**: 消費済み nonce で再アクセス時にそのままサーバー通信してエラー表示する。
- **OK**: 消費成功時にストレージへ記録し、再訪時は先行クライアント判定で正常な「使用済み案内 UI」を表示する。
- **参照**: `apps/web/src/routes/(public)/auth.extension-sync.tsx`, `packages/backend/convex/extensionAuth.ts`

### CSS / モバイル / iOS Safari・PWA 固有の罠

- **固定フッター & セーフエリア**: 主要アクション群は画面下部固定フッターに統一し、iOS ホームバー干渉を防ぐセーフエリア余白（`pb-[env(safe-area-inset-bottom)]` 等）を確保する。
- **ネガティブマージン横揺れ**: 親のパディング（`p-4 sm:p-6`）とブレークポイントを必ず一致させる（`-mx-4 sm:-mx-6 px-4 sm:px-6`）。
- **最外層 `overflow-x-hidden` 禁止**: `overflow-y: auto` 化により `window.scrollY` が動かず `useScrollHeader` が停止する。横スクロール抑制はテーブル等の局所 `<div className="overflow-x-auto">` で行う。
- **iOS 自動ズーム防止**: `<input>` / `<textarea>` はモバイルで必ず `text-base`（16px）以上（デスクトップ縮小は `text-base md:text-sm`）。
- **UI 折り返し副作用**: 外部 AI 提案の無条件 `whitespace-normal` はボタン高さ崩れを招くため、レスポンシブパディング・文字サイズ調整（`px-2.5 sm:px-4 text-xs sm:text-sm`）を優先。
- **iOS WebKit ドラッグスクロール & `:active` 残留**: ドラッグ連続呼出しで `window.scrollTo({ behavior: "smooth" })` はキューイング暴走するため、タップ（ネイティブ smooth）とドラッグ（6px閾値後の自前 rAF lerp: 最小1px移動・3フレーム停滞検知・800ms上限・`wheel`/`touchmove` 即時キャンセル）を分離。ドラッグ要素に `:active` を使わず JS 状態＋`-webkit-tap-highlight-color: transparent`＋`touch-action: none` で制御する。
- **参照**: `apps/web/src/components/IndexScrollBar.tsx`

### 日本語 IME 変換中のデバウンス検索誤発火

- **NG**: `onChange` + `setTimeout` のみでデバウンス検索し、変換未確定文字で URL 遷移して変換を破壊する。
- **OK**: `onCompositionStart` / `onCompositionEnd` で `isComposing` を管理し、変換中はタイマーを保留する。

### `@dnd-kit`（SSR / タッチ / 歪み）の注意点

- **OK**: (1) `React.useId()` を `<DndContext id={dndId}>` に渡して SSR ハイドレーション保護、(2) `PointerSensor` に `{ activationConstraint: { distance: 5 } }` でクリック誤爆防止、(3) ドラッグハンドルのみ `touch-none`、(4) `CSS.Transform` ではなく `CSS.Translate.toString(transform)` で歪み防止、(5) `UniqueIdentifier` は `cred.id ?? \`cred-${index}\``で`undefined` 回避。
- **参照**: `apps/web/src/components/records/RecordForm.tsx`, `apps/web/src/components/records/CredentialFieldsCard.tsx`

### TanStack Router Search Params の数値デシリアライズと Zod

- **NG**: `validateSearch` で `z.string().optional()` を使い、`?loginId=1` が数値デシリアライズされて Zod エラークラッシュする。
- **OK**: `z.coerce.string().optional()` で文字列へ安全変換する。
- **参照**: `apps/web/src/routes/(app)/records/new.tsx`

### jsdom 単体テスト & UI 文言変更時の同期

- **Radix UI DropdownMenu / Popover**: `fireEvent.click` で開かない場合は `fireEvent.keyDown(trigger, { key: "Enter" })` または `" "` を使う。
- **`HTMLElement.prototype.scrollTo`**: jsdom で未定義の場合があるため `contentRef.current?.scrollTo?.(...)` とオプショナルチェーンで呼ぶ。
- **UI 文言変更**: E2E だけでなく Testing Library 単体テスト（`*.spec.tsx`）と `.docs/` の文言引用を grep 確認・同期する。
- **参照**: `apps/web/src/components/PasscodeProvider.tsx`, `apps/web/tests/PasscodeProvider.spec.tsx`
