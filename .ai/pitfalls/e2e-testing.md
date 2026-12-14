# Pitfalls: E2E テスト & クライアントルーティング

Playwright E2E・Vitest Browser Mode・クライアント遷移における落とし穴と回避法。

### テスト失敗時のプロダクションコード独断改変

- **NG**: 原因未精査のままプロダクションコードや `data-testid` を独断変更する。
- **OK**: まずテスト側の待機・フィクスチャを見直し、プロダクション修正が必須なら事象・原因・修正案を報告して事前承認を得る（参照: `GEMINI.md`）。

### Playwright `extraHTTPHeaders` による外部 API CORS 拒否

- **NG**: `playwright.config.ts` の `use.extraHTTPHeaders` にバイパスヘッダーを設定し、Google Identity Toolkit 等の外部 API まで付与されて CORS プリフライト失敗（`auth/network-request-failed`）。
- **OK**: `apps/web/e2e/support/test-fixtures.ts` の `context.route` で `baseURL` 同一オリジン宛てのみヘッダー注入する。

### 未認証ガード (`(app)/route.tsx`) の `useEffect` 無限リダイレクト

- **NG**: `navigate({ to: "/login", search: { redirect: location.href } })` の依存配列に `location.href` を入れ、中間 URL 変化でナビゲーションが連続 Abort・スピナー固定。
- **OK**: `useRef(false)`（`hasRedirectedRef`）で未認証遷移を1回のみ実行するようガードする。

### ログアウト時の `signOut(auth)` 先行による Cookie 削除中断

- **NG**: `await signOut(auth)` を先に呼ぶと `onAuthStateChanged` の未認証遷移で進行中の `await logout()` fetch が中断（`TypeError: Failed to fetch`）され Session Cookie が残存。また `logout()` 失敗時に `signOut(auth)` が未実行だと再読込で認証復元される。
- **OK**: `await logout()`（Cookie 削除）を先に実行しつつ、`try / finally` で失敗時も必ず `await signOut(auth)` を完了させる（参照: `.ai/patterns.md`）。

### 家族所属状態によるログアウト UI 分岐 & 家族作成直後の完了モーダル

- **NG**: 画面直下の「ログアウト」ボタン固定参照（家族所属後は `UserMenu` 内に移動）、または家族作成直後の「家族グループができました！ 🎉」モーダル未クローズで後続クリックが遮断・タイムアウト。
- **OK**: 画面直下に無ければ `[data-testid="user-menu-trigger"]` 経由でログアウトする。`ensureFamilyAssigned` では「家族設定を見る」ボタン（`getByRole("button", { name: "家族設定を見る" })`）の短時間待機（待機タイムアウトとクリック失敗は分離処理）でモーダルを閉じる。

### 大量暗号化 E2E タイムアウト & Worker フィクスチャタイムアウト不足

- **NG**: 35件暗号化＋OGP/ルビ取得テストや 8並列ワーカー初回認証セットアップを既定 30秒で実行し `Timeout 30000ms exceeded` で落ちる。
- **OK**: 大量処理スイートは `test.setTimeout(300_000)` を明示し、`workerStorageState` は `{ scope: "worker", timeout: 120_000 }`・`auth.setup.ts` も `test.setTimeout(120_000)` に揃える。

### Preview 環境の動的 Convex CSP 違反 & CI トレース機密漏洩（CWE-200）

- **NG**: `VERCEL_ENV === "preview"` で固定 Convex URL のみ CSP 許可して接続全滅。またはパブリック CI で `trace: "on-first-retry"` を有効化し、`trace.zip` にバイパスヘッダーやトークンを載せて Artifact 公開。
- **OK**: Preview 環境のみ `connect-src` に `wss://*.convex.cloud https://*.convex.cloud` を許可（Production は単一ドメイン固定）。`playwright.config.ts` は `trace: process.env.CI ? "off" : "on-first-retry"` とし、`upload-artifact` から `!apps/web/test-results/**/*.zip` を除外（デバッグは `screenshot: "only-on-failure"` と HTML レポート）。

### 未認証ガード検証時の `page.goto` `net::ERR_ABORTED`

- **NG**: 保護ルート（`/family` 等）へ直接 `page.goto` すると即時クライアントリダイレクトで `net::ERR_ABORTED` が発生しテスト失敗。
- **OK**: `Promise.all([page.waitForURL(u => u.pathname === "/login", { timeout: 20000 }), page.goto("/family").catch(e => { if (!e.message.includes("ERR_ABORTED")) throw e; })])` で並列待機・許容する（参照: `apps/web/e2e/logout.spec.ts`）。

### Convex Preview 再利用時のゴミデータ連鎖 & クラウド枠枯渇

- **NG**: 途中失敗した `pnpm test:e2e`（再利用モード）を放置して残留データで後続テストが連鎖失敗、またはローカル反復で Convex クラウド月間枠（Usage Limit）を枯渇。
- **OK**: ローカル反復は Docker Self-hosted（`pnpm test:e2e:local` / `packages/backend/docker-compose.local.yml`, `http://127.0.0.1:3210`）を使いクラウド消費ゼロにする。Preview 不整合時・最終検証時は `pnpm test:e2e:clean`（`--preview-create`）で完全初期化する。

### ローカル Convex (Docker) の環境変数注入漏れ & `CONVEX_DEPLOYMENT` 衝突

- **NG**: `convex deploy` のみで `CONVEX_INTERNAL_SECRET` 未注入（`/getUserByFirebaseUid` が 401）、または `--env-file` 省略で `.env.local` の `CONVEX_DEPLOYMENT` と `CONVEX_SELF_HOSTED_URL` が衝突。
- **OK**: `packages/backend/scripts/setup-local-convex.ts` で deploy 後に `--env-file=${localEnvFile}` を明示して `convex env set CONVEX_INTERNAL_SECRET=...` / `DISABLE_EMAIL_DELIVERY=true` を実行し、失敗時は握りつぶさず例外中断する。

### 並列ワーカー UID 共有・空振りタイムアウト待機・未所属直遷移

- **NG**: 並列ワーカーで単一 UID / `storageState` を共有（Cookie 競合・`logout.spec.ts` の `revokeRefreshTokens` 干渉）、`try/catch` 固定待機で数十秒空振り、または未所属のまま `/records/new` へ直遷移してガードで要素消失。
- **OK**: `workerStorageState` / `getWorkerIdentity` で Worker 単位（および `logout` 専用）に UID を分離。分岐待機は `.or(...).first().waitFor({ state: "visible" })` を使い、家族必須テストは `ensureFamilyAssigned` を先行実行する。

### Convex + Firebase Auth 回収順序と Source of Truth 消失

- **NG**: `purgeConvexDataForUid` が失敗したのに `deleteE2EFirebaseUserIfDynamic(uid)` を実行すると、次回検知の SSoT（`listStaleE2ETestUids` の `auth.listUsers` 走査）が消え Convex 孤立データが永久回収不能になる。
- **OK**: パージ関数の戻り値を `Promise<number | null>` として成功（0件含む）と失敗（`null`）を厳格区別し、`deleted !== null` の場合のみ Firebase ユーザーを削除する。

### Vitest 単一ファイル実行のカバレッジ閾値エラー

- **NG**: `pnpm vitest run <file>` が PASS にもかかわらずグローバル閾値未達で exit code 1 になり、テスト故障と誤認して設定やプロダクションを変更する。
- **OK**: 単一ファイル確認時は `--coverage.enabled=false` を付与し、全体網羅率は `pnpm test` で検証する。

### Vitest Browser Mode の peerDependencies 分裂 & Windows サンドボックス接続拒否

- **NG**: `@opentelemetry/api` バージョン不一致で `vitest` が複数インスタンスに分裂し、`_clearScreenPending` 型衝突や `BrowserCommandContext.page` 未定義エラーが発生。また Windows サンドボックス下では `net::ERR_NETWORK_ACCESS_DENIED`。
- **OK**: `pnpm-workspace.yaml` の `overrides` に `"@opentelemetry/api": "^1.10.0"` を統一指定し、ブラウザコマンド実装（`cdp-authenticator.ts` 等）に `import type {} from "@vitest/browser-playwright";` を明示。ブラウザ結合テストはサンドボックス外で実行する。

### フルリロード直後の Convex WebSocket 認証完了前レースコンディション

- **NG**: `/settings/bulk` 等へ `page.goto` 直後に操作すると、Firebase Auth（~100ms）のみ待って描画された UI が Convex WebSocket 認証完了（~800ms）前に命令的 `convex.query` を送信し、`Unauthenticated` が `catch` で握られて処理が空振りする。
- **OK**: 命令的 Convex 呼び出しの起点 UI（`apps/web/src/routes/(app)/settings/bulk.tsx` 等）では `useConvexAuth()`（`!isLoading && isAuthenticated`）と `useAccount()`（`!isLoading && activeAccount != null`）が揃う単一 `isReady` 状態を定義し、完了まで入力 UI を非活性/準備中表示にする。
