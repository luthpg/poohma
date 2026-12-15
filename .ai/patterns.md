# PoohMa Implementation Patterns

再利用可能な実装パターンの高密度索引（実装の詳細は各参照ファイルを参照）。

## 目次

- **Backend / Convex**: [1. customBuilders](#1-convex-custombuilders) / [2. RLS](#2-rls-drive型-acl) / [8. convex-test](#8-convex-test-統合テスト) / [14. 有界並行I/O & プロジェクション](#14-convex-有界並行io--一覧プロジェクション) / [15. 監査ログ](#15-監査ログ記録-logauditevent)
- **E2EE / 認証 / ServerFn**: [3. エンベロープ暗号](#3-e2ee-エンベロープ暗号化再ラップ) / [4. ConvexHttpClient分離](#4-server-functions-と-convexhttpclient-分離) / [5. ログアウト多タブ同期](#5-ログアウト制御と多タブ同期) / [6. アカウント切替破棄](#6-アカウント切替時の状態キャッシュ破棄) / [10. 非同期UIDガード](#10-バックグラウンド非同期処理のuid状態ガード)
- **Frontend / UI / PDF**: [7. 五十音ソートキー](#7-五十音アルファベット正規化ソートキー) / [11. インラインタグ候補](#11-モバイルキーボード回避型インラインサジェスト-taginput) / [12. 多段Stickyヘッダー](#12-多段-sticky-section-headers-recordform) / [13. 同時編集 & 楽観的ロック](#13-同時編集プレゼンスと楽観的ロック) / [16. 非技術者UI表現 & JpText](#16-uiテキスト平易化--jptext-日本語整形) / [17. CSV差分インポート & Code Splitting](#17-csv差分インポート仮想スクロールcode-splitting) / [18. クライアントPDFサブセット生成](#18-クライアントpdf生成日本語フォント遅延ロード)
- **運用**: [9. ドキュメント横断セルフレビュー](#9-ドキュメント横断セルフレビュー)

---

### 1. Convex customBuilders

- 生の `query`/`mutation` は export 禁止。認可レベルに応じて `identityVerified*`（初期登録のみ） / `authenticated*`（IDOR防止） / `familyBound*`（家族所属） / `familyAdmin*` / `recordAdminMutation` / `systemAdmin*` を使い分ける。
- **参照**: `packages/backend/convex/customBuilders.ts`

### 2. RLS (Drive型 ACL)

- 閲覧は `requireContentAccess(ctx.user, record)`、編集・削除・共有解除・管理者変更は `requireAdminAccess(ctx.user, record)` を必ず経由（インライン評価禁止）。
- **参照**: `packages/backend/convex/rls.ts`

### 3. E2EE エンベロープ暗号化・再ラップ

- 新規: `generateDEK()` → `encrypt(hint, dek)` → `wrapDEK(dek, masterKey)`。
- 移行・パスコード変更: ヒント本体を再復号せず `unwrapDEK(..., oldMasterKey)` → `wrapDEK(dek, newMasterKey)` のみで完了（`reWrapCredential`）。
- **参照**: `packages/crypto/src/index.ts`

### 4. Server Functions と ConvexHttpClient 分離

- `ConvexHttpClient` は `setAuth()` で内部状態を持つため、モジュールグローバル共有せずリクエストごとに `new ConvexHttpClient(env.VITE_CONVEX_URL)` を生成。
- **参照**: `apps/web/src/services/auth.functions.ts`

### 5. ログアウト制御と多タブ同期

- `localStorage.setItem("poohma_logout", ...)` をセットし、`await logout()`（Cookie削除）を実行した上で、失敗時も `try / finally` で捕捉して必ず `await signOut(auth)` を完了させる（Firebase ユーザー残存による再読込時の自動復元を防止）。他タブは `window.addEventListener("storage", ...)` で即時未認証化。
- **参照**: `apps/web/src/hooks/useConvexFirebaseAuth.ts`

### 6. アカウント切替時の状態・キャッシュ破棄

- `PasscodeProvider` で `masterKey = null`（再ロック）、`AccountProvider` で `clearQueryCache()` と `queryClient.invalidateQueries()` を即実行。
- **参照**: `apps/web/src/components/AccountProvider.tsx`, `apps/web/src/components/PasscodeProvider.tsx`

### 7. 五十音・アルファベット正規化ソートキー

- グループ順位2桁ゼロ埋め＋NFKC正規化文字列で `sortKey` を生成し、`by_family_sortKey` インデックスでフルスキャンなしソート取得。
- **参照**: `packages/shared/src/utils/index-group.ts`

### 8. `convex-test` 統合テスト

- `convexTest(schema, modules)` + `t.withIdentity({ subject })` で customBuilders・RLS・DB トランザクションをインメモリ検証。`scheduler` 発火時は末尾で `await t.finishInProgressScheduledFunctions()`。
- **参照**: `packages/backend/tests/test-helpers.ts`, `packages/backend/tests/convex-records.spec.ts`

### 9. ドキュメント横断セルフレビュー

- データモデル変更（`code-design.md` 4章, `.docs/architecture/data-model.md`, `.ai/domain.md`）、API変更（`code-design.md` 7章）、認証/ストレージ変更（`code-design.md` 5/8章, `security-model.md`）を `git diff --stat` 起点で横断同期。

### 10. バックグラウンド非同期処理のUID・状態ガード

- `await user.getIdToken()` 等の**開始前と完了直前（書き込み前）の双方**で `auth?.currentUser?.uid === user.uid && !localStorage.getItem(LOGOUT_FLAG_KEY)` を検証し、変化時は即 no-op。

### 11. モバイルキーボード回避型インラインサジェスト (`TagInput`)

- OSK に隠れる Combobox を避け、入力欄直下に横スクロール候補チップを常時表示（選択済みを前方ソート、`onMouseDown: e.preventDefault()` でフォーカス維持）。

### 12. 多段 Sticky Section Headers (`RecordForm`)

- グローバルヘッダー（`h-16`）に連動してセクション見出しに `sticky top-16 z-10 bg-card/95 backdrop-blur` を付与し、追加ボタンを常時視認可能にする。

### 13. 同時編集プレゼンスと楽観的ロック

- **Soft Advisory (`recordEditingSessions`)**: TTL 5分、30秒ハートビート＋`visibilitychange: visible` 即時更新、1分cron（500件バッチ）で期限切れ削除。他者をブロックせず `duration: Infinity` トーストで通知。
- **Hard Invariant (`updateRecord`)**: 単調増加 `revision` 突合で `CONFLICT` 検知 →「最新を読み込む / 上書き保存 (`force: true`)」ダイアログ提示。保存成功時にセッション自動削除。
- **参照**: `packages/backend/convex/records.ts`

### 14. Convex 有界並行I/O & 一覧プロジェクション

- 無制限 `Promise.all` を禁止し、`asyncMapBounded(items, fn, chunkSize)`（32〜64件チャンク）＋ `getRecordsPaginated` で同時 I/O 上限（1,000 ops）を回避。
- 一覧（`getRecords`）は暗号化フィールド（`passwordHint*`）を除外したプロジェクションのみ返却し、詳細画面の `getRecordDetail` と分離。
- **参照**: `packages/backend/convex/records.ts`

### 15. 監査ログ記録 (`logAuditEvent`)

- `actorDisplayName` を操作時点でスナップショット保存。`ownerType === "family"` のみ `familyId` を付与。ヒント閲覧（`logRecordHintView`）はクライアント側 `.catch(() => {})` で UI 非ブロック。24時間cron で再帰バッチ削除（100件単位）。
- **参照**: `packages/backend/convex/auditLogs.ts`

### 16. UIテキスト平易化 & `JpText` 日本語整形

- 技術用語を家族向け表現へ置換（OGP→サイト情報、復号→読み込み/ロック解除、競合→他のご家族の更新と重複、マスターキー→家族データ/暗号鍵、セッション終了→ログアウトしてログイン画面に戻る）。
- `JpText`（BudouX）で文末以外の句点（`。`）直後に `<br />`、単語間に `<wbr />` を再帰適用。
- **参照**: `apps/web/src/components/JpText.tsx`

### 17. CSV差分インポート・仮想スクロール・Code Splitting

- **パース**: PapaParse `header: true` + `transformHeader: trim()`（列順不同対応）。空セルは既存値維持（SKIP）、新規行 `OwnerType` 省略時は `defaultOwnerType` 適用・不正値は `ERROR` 化。解析開始時の `(accountId, defaultOwnerType)` を確定前まで整合性検証。
- **軽量化**: `getRecordsForDiffImport` は平文メタデータのみ取得、`processInChunks`（10件ごと `setTimeout(0)`）で 60fps 維持。
- **仮想スクロール**: 単一スクロールコンテナ直下に `min-w-[850px]` ラッパーを置き `sticky top-0` ヘッダーと行リストを同居させ横スクロール完全一致＋行 `React.memo`。
- **Code Splitting**: `UserMenu` から重い CSV/仮想化依存を `/settings/bulk` と `React.lazy` へ分離（92kB → 37kB）。
- **参照**: `apps/web/src/components/bulk/CsvImportPreviewTable.tsx`, `apps/web/src/hooks/useImportCsvDiff.ts`

### 18. クライアントPDF生成・日本語フォント遅延ロード

- `@cantoo/pdf-lib` + `@cantoo/fontkit` を使用し、`apps/web/public/fonts/NotoSansJP-Regular.ttf` を PDF 生成時のみオンデマンド取得＋メモリキャッシュ。`embedFont(fontBytes, { subset: true })` で数十KBに軽量化し、取得失敗時は Helvetica＋ASCII フォールバック。
- **参照**: `apps/web/src/lib/recovery-kit.ts`
