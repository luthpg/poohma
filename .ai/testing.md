# PoohMa Testing Strategy & Guide

PoohMa のテスト構成、主要パターン、実行コマンド、および検証ルール。

## 1. テスト構成・配置規則・コマンド

| 対象                   | ツール                                  | 配置パターン                                              | 主な役割                                                                        |
| :--------------------- | :-------------------------------------- | :-------------------------------------------------------- | :------------------------------------------------------------------------------ |
| **Backend (Convex)**   | `convex-test` + `vitest`                | `packages/backend/tests/*.spec.ts`                        | Schema, `customBuilders`, RLS, トランザクション, スケジューラ, 監査ログ         |
| **Crypto / Shared**    | `vitest` + Node Web Crypto              | `apps/web/tests/*.spec.ts` 等                             | PBKDF2, DEK/MasterKey ラップ, リカバリーコード, ソートキー, バリデーション      |
| **Web UI / Hooks**     | `@testing-library/react` + `vitest`     | `apps/web/tests/*.{spec,test}.{ts,tsx}`                   | `PasscodeProvider`, `AccountProvider`, フォーム・バックオフ・切替リセット       |
| **Browser E2E (E2EE)** | `@vitest/browser-playwright` + Chromium | `apps/web/tests/browser-e2e/*.browser.test.{ts,tsx}`      | 実ブラウザ Web Crypto, CDP Virtual Authenticator (PRF), 再暗号化                |
| **Chrome 拡張機能**    | `vitest` (Node)                         | `apps/extension/tests/*.spec.ts`                          | URL 正規化・オリジン検証, 認証/マルチアカウントストレージ, バックオフ, PSL 照合 |
| **Full-Stack E2E**     | `@playwright/test` + Firebase Admin SDK | `apps/web/e2e/*.spec.ts`（補助: `apps/web/e2e/support/`） | ログインブートストラップ〜暗号化保存・復号・一括操作の貫通検証                  |

- **主要コマンド**:
  - `pnpm test`: Node ユニット・Storybook・`browser-e2ee` 一括実行
  - `pnpm --filter @poohma/web test:browser`: Browser E2E のみ高速実行
  - `pnpm test:e2e:local`: Docker ローカル Convex（クラウド枠消費ゼロ）で Full-Stack E2E をワンショット実行（デバッグ維持は `pnpm convex:local:setup` / 終了 `pnpm convex:local:stop`）
  - `pnpm test:e2e`: Preview Deployment（`preview/e2e-test`）再利用で Full-Stack E2E 実行（完全初期化は `pnpm test:e2e:clean`）
  - `pnpm verify`: Typecheck → Lint/Format → Test → Build の一括品質パイプライン

## 2. Backend / Crypto / UI テストパターン

- **Convex (`convex-test`)**:
  - `convexTest(schema, import.meta.glob("@/../convex/**/*.ts"))` でインメモリ実行。`t.run(ctx => ...)` でシード（`packages/backend/tests/test-helpers.ts` の `createTestUserData` 利用可）、`t.withIdentity({ subject, email, emailVerified })` で認証コンテキストを生成。
  - RLS 拒否は `rejects.toThrow("Access denied")` を検証。システム管理者拒否（`customBuilders.systemAdmin*` / `assertSystemAdmin`）は、未認証・メール未確認で `rejects.toThrow("Unauthenticated: Valid verified email required")`、認証済みの非管理者で `rejects.toThrow("Forbidden: System admin permission required")` を区別して検証。
  - 監査ログ結合テスト（`packages/backend/tests/convex-audit-logs.spec.ts`）では Zero-Knowledge（`auditLogs.metadata` に平文ヒント・暗号資材を含まない）、生成、IDOR 防止、TTL クリーンアップを検証。
- **Crypto / E2EE**: Node 組み込み `globalThis.crypto.subtle` で PBKDF2・ラップ/アンラップ・破損データ異常系（`crypto.spec.ts`）、Crockford Base32 正規化・類似文字置換・ハッシュ照合（`recovery-kit.spec.ts`）を検証。
- **UI / Provider**: `renderHook` / `act` でパスコード誤入力の指数バックオフ（3回失敗後ロックアウト）、アカウント切替時の `masterKey` リセット、WebAuthn 非対応時の graceful fallback を検証。

## 3. Full-Stack E2E アーキテクチャ (`@playwright/test`)

- **Origin-scoped 保護バイパス (`apps/web/e2e/support/test-fixtures.ts`)**: `playwright.config.ts` の `use.extraHTTPHeaders` へグローバル設定してはならない（外部 Google Identity Toolkit への CORS プリフライト失敗原因）。`context.route("**/*", ...)` で `baseURL` 同一オリジン宛て通信のみに `x-vercel-protection-bypass` / `CF-Access-Client-*` を注入する。
- **並列ワーカー分離 & 自動クリーンアップ**:
  - `apps/web/e2e/support/ensure-test-user.ts` & `cleanup.ts` が Worker（`parallelIndex` × 実行スコープ）単位で独立した Firebase UID / `storageState` を発行し、`auth.teardown.ts` で Convex データ一括パージと動的/残留 Firebase ユーザー回収を実施。
  - `apps/web/e2e/support/timing-reporter.ts`: 機密値を除いた所要時間・リトライ回数を `test-results/e2e-timings.json` と GitHub Actions Job Summary へ出力。
- **主要スイート**:
  - `public-routes.spec.ts`: LP・規約・未認証ガード（`/dashboard`, `/family` → `/login`）
  - `auth.setup.ts`: Firebase Admin SDK カスタムトークン＋Bridge IIFE による `signInWithCustomToken`・Worker 0 認証保存（`e2e/.auth/e2e-user.json`）
  - `dashboard.spec.ts`: ログイン済み遷移・`/login` 自動リダイレクト・`/records/new` 検証・`/settings` のデフォルト共有設定変更 → 新規登録反映（`try / finally` で `"user"` 復元）
  - `family-name-edit.spec.ts`: 管理者による家族名変更・キャンセル
  - `onboarding-tour.spec.ts`: 家族作成→オンボーディング→サンプル投入→詳細復号→後半ツアー完走
  - `logout.spec.ts`: 専用 UID（`e2e-${runScope}-logout`）で他ワーカーへの `revokeRefreshTokens` 干渉を回避しつつセッション破棄を検証
  - `e2ee-seed-import.spec.ts`: 家族作成→35件 CSV 暗号化投入→復号→35件一括削除→`deleteAccount` 退会クリーンアップの一貫ジャーニー、および一括公開設定変更の独立検証
- **バックエンド環境分離**:
  - **ローカル (`pnpm test:e2e:local`)**: Docker（`ghcr.io/convex/convex-backend`）起動→デプロイ→`DISABLE_EMAIL_DELIVERY=true` 設定→`apps/web/e2e/.env.e2e-local` 出力（最優先読込）→ポート 3100（`reuseExistingServer: false`）で Vite 起動→テスト→自動停止。
  - **Preview (`pnpm test:e2e`)**: `packages/backend/scripts/setup-preview.ts` が `CONVEX_PREVIEW_DEPLOY_KEY` で `preview/e2e-test` を差分デプロイし `apps/web/e2e/.env.e2e-preview` 出力（内部で `convex deploy` するため手動 `convex dev --once` 不要。キー未設定時は dev へフォールバック）。CI（`deploy-staging.yml`）では `deploy-staging` と `deploy-e2e` を並列実行し、固定 staging alias へ E2E 環境変数が混入しない設計。

## 4. テスト運用・検証ガードレール

- **プロダクションコード独断改変禁止（`GEMINI.md` 連動）**: 失敗時はまずテスト側の待機・アサーション・フィクスチャを疑う。プロダクション修正が不可欠な場合は、事前に事象・原因・修正案と影響を報告してユーザー承認を得てから着手する。
- **クリーンアップ思想**: `vitest` は `beforeEach` 作成・`afterEach` 削除/退会で完全冪等化。E2E の複合シナリオ最終段ではレコード削除だけでなく `deleteAccount` まで完了し、家族未所属状態へ戻す。
- **コミット前 E2E 検証義務**: UI / 認証 / E2EE / Convex / CSV 等の結合動作に影響する変更は、静的検証やユニットテストのみで完了とせず、`pnpm convex:dev:once`（Convex 変更時）＋ `pnpm test:e2e:local`（または `pnpm test:e2e`）全件合格を確認してからコミットする。
- **Vitest 単一ファイル実行時のカバレッジ罠**: `pnpm vitest run <file>` はグローバルカバレッジ閾値（Lines 50%, Branches 40% 等）未達で PASS でも exit code 1 になる。個別確認時は `--coverage.enabled=false` を付与し、網羅率は `pnpm test` / `pnpm test:coverage` で全体検証する。
