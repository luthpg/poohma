# Pitfalls: Convex & バックエンド開発

Convex バックエンド（`packages/backend`）開発・移行・テストにおける落とし穴と回避法。

### `convex dev` 常駐と開発環境へのワンショット反映（`--once`）

- **NG**: 常駐 `convex dev` を AI から実行（終了しない）、または `pnpm convex:codegen` のみで済ませて開発クラウド（`dev:...`）へ関数未反映のまま E2E を失敗させる。
- **OK**: 関数・スキーマ変更後は必ず `pnpm convex:dev:once` でワンショット反映＋型生成する。

### `ConvexHttpClient` のグローバル共有による認証混線

- **NG**: Server Functions で `ConvexHttpClient` をモジュールグローバル共有し、`setAuth(token)` の状態がマルチユーザー間で汚染される。
- **OK**: リクエストごとに `new ConvexHttpClient()` を生成する。

### Convex `FunctionReference`（`api.*`）の Proxy 構造とキャッシュキー衝突

- **NG**: `JSON.stringify(query)` が常に `"{}"` を返すため、キャッシュキーが衝突し別クエリ結果が混入してクラッシュ（React error #31）。
- **OK**: `query[Symbol.for("functionName")]` を参照する `apps/web/src/hooks/usePersistentQuery.ts` の `getQueryFunctionKey` を使う。

### 生の `query`/`mutation` 直接 export と RLS インライン評価の禁止

- **NG**: 認可なしで直接 export、または `record.ownerType === "family"` 等を各関数でアドホックに評価。
- **OK**: 必ず `packages/backend/convex/customBuilders.ts` と `packages/backend/convex/rls.ts` ヘルパーを経由する。

### Firebase UID（`string`）と Convex ID（`Id<"users">`）の混同

- **NG**: `userId as unknown as Id<"users">` の型アサーションで `v.id("users")` バリデーション失敗を招く。
- **OK**: `users.syncUser` が返す実在の `_id` を渡す。

### SSR 初期データ（`getUserByFirebaseUid`）と CSR（`getAccounts`）の構造不整合

- **NG**: `getUserByFirebaseUid` の `accounts` に `family`（暗号化メタデータ）が含まれず、SSR 直後の E2EE 操作が失敗する。
- **OK**: 各アカウントの `familyId` から `family` ドキュメントを取得し、`getAccounts` と完全一致するスキーマで返す。

### メンバーキックの自己除名防止と Export Vault の KDF 保存漏れ

- **NG**: `familyId` のみで検索して同一人物の別アカウント・自分自身を除名、または `pendingExportVaults` に `kdfIterations` / `cryptoVersion` を保存し忘れる。
- **OK**: `targetAccountId` で (1) 自己除名禁止、(2) 同一 `userId` 除名禁止、(3) 同一家族確認を検証し、KDF パラメータも必ず退避する。

### Mutation/Query での `node:crypto` 不可と定数時間比較（`timingSafeEqual`）

- **NG**: V8 サンドボックスの Mutation/Query で `node:crypto` を import、または `===` や入力長依存ループ（CWE-208 / CWE-400）で比較。
- **OK**: `packages/backend/convex/cryptoUtils.ts` の固定長（`FIXED_COMPARE_LENGTH = 256`）純粋 TS 実装 `timingSafeEqual` を使う。

### デモファミリーリセットのリポジトリレス実行と監査ログ削除境界

- **NG**: Cron で `npx convex run` のため毎回 checkout/Node setup する、通常 `kickMember` でゴミデータやメール枠を消費する、または `targetAccountId` を無差別走査して他ファミリー管理者の監査証跡まで消去する。
- **OK**: `http.ts` の `/resetDemoFamily`（定数時間シークレット認証）を `curl` 1行で実行。デモゲストの個人レコードも削除・通知スキップ・`joinRequests` は48時間超のみ削除・10分クールダウン適用。監査ログ削除は `familyId`/`ownerFamilyId === demoFamilyId`・削除レコード紐付け・デモ固定管理者の `by_userId_createdAt`（他ファミリー ID は除外）に厳格限定する。

### 非対話 `convex deploy` のハング・Monorepo Cwd・移行前後1:1突合

- **NG**: (1) 非対話シェルから本番 `convex deploy` を叩いて `(Y/n)` でハング、(2) `pnpm -F @poohma/backend exec convex export --path packages/backend/...` で二重パス `ENOENT`、(3) ルートや旧ディレクトリから `convex deploy` して関数0件上書き（`no providers configured`）、(4) ステータスだけで移行完了と判断。
- **OK**: (1) 本番デプロイはユーザー対話ターミナルへ委任、(2) パッケージ相対パス（`.local/migrations/...`）で事前 `mkdir`、(3) 必ず `pnpm --filter @poohma/backend`（`pnpm server deploy`）指定、(4) 移行前後の `convex export` ZIP 内 `documents.jsonl` を全件 1:1 機械突合する。
- **参照**: `.ai/workflows/one-shot-migration.md`, `packages/backend/convex/schema.ts`

### `convex-test` の予約タスク漏洩（`EnvironmentTeardownError`）

- **NG**: `ctx.scheduler.runAfter` を呼ぶ Mutation のテストを待機せず終了し、teardown 後に遅延実行されてクラッシュ。
- **OK**: `createTestModules` でメールアクションをモック化し、テスト末尾で `await t.finishInProgressScheduledFunctions()` を呼ぶ。
- **参照**: `packages/backend/tests/test-helpers.ts`

### クエリ重複発火・インデックス未使用・ヘルスチェックの `.collect()` による DB I/O 枯渇

- **NG**: 同一画面の親子で微妙に引数が違う `useQuery(api.records.getRecords, ...)` を多重発火、全件取得後に JS `.filter()`、または内部ヘルスチェックで `.collect()` して無料枠を消費し外部 API 遅延を DB 障害と誤認。
- **OK**: 画面ルートで単一 `useQuery` を発行し props 伝搬＋`useMemo`、頻出条件は複合インデックス（`by_family_isArchived` 等）で DB 側除外、内部 Ping は `.take(1)` に純化し外部 REST API 計測と分離する。
- **参照**: `apps/web/src/routes/(app)/dashboard.tsx`, `packages/backend/convex/records.ts`, `packages/backend/convex/admin/system.ts`
