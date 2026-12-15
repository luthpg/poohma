# PoohMa Invariants

変更によって絶対に破壊してはならない設計上・セキュリティ上・データ整合性上の不変条件。

## 1. E2EE & 暗号鍵管理

- **平文非送信・非保存**: パスワードヒント・家族パスコード・マスターキーの平文をサーバーへ送信・保存しない（暗号化・復号はブラウザ Web Crypto API で完結）。メタデータ（サービス名・URL・メモ・タグ・ログインID）は意図的に平文保存。
- **DEK エンベロープ暗号化必須**: すべてのヒント暗号化・復号は DEK（AES-GCM 256）経由を必須とし、マスターキー直接暗号化へのフォールバック禁止。
- **クライアントメモリ限定 & 最小権限**: マスターキーは `PasscodeProvider` の揮発性メモリのみ保持（マスターキー・家族パスコード平文ともにブラウザ Storage 永続化禁止）。読み取り専用復号（`PasscodeProvider.decryptHint` 等）は `unwrapDEK(..., false)` で `extractable: false` にする。
- **WebAuthn PRF スコープ**: ローカル IndexedDB 内の家族パスコード暗号化保存のみに使用（サーバー認証・マスターキー直接導出には関与しない）。
- **KDF 後方互換**: `packages/crypto/src/index.ts` の `KDF_VERSIONS` は**追記のみ**（既存バージョン変更・削除厳禁）。復号時はファミリー記録の `kdfIterations` / `cryptoVersion` を動的適用（未設定時デフォルト `300_000` / `version: 1`）。

## 2. 認証・認可・アクセス制御

- **Convex カスタムビルダー強制**: 生の `query` / `mutation` の直接 export 禁止。必ず `packages/backend/convex/customBuilders.ts` 経由。
- **システム管理者フェイルセーフ**: `assertSystemAdmin`（Firebase 認証＋`emailVerified: true`＋`ADMIN_EMAILS` ホワイトリスト。未設定時は全拒否）。E2EE により管理者でもヒント・マスターキーは復号不可。
- **IDOR 防止**: `resolveAccount` で `user.userId === identity.subject` を厳格検証し、他人の `accountId` は即時 `Unauthorized` 拒否。
- **RLS 二層防御 (`packages/backend/convex/rls.ts`)**:
  - 閲覧（`requireContentAccess`）: 個人所有は本人のみ、家族共有は同一家族全員（`viewer` 含む）。
  - 管理・編集・削除・一括操作・編集セッション（`requireAdminAccess`）: 個人所有は本人のみ、家族共有はファミリー管理者（`getEffectiveFamilyRole === "admin"`）または `record.admins` 保持者のみ。家族境界不一致は即時拒否し、一括操作（`bulkArchiveRecords` / `bulkUnarchiveRecords` / `deleteRecords` 等）では1件でも権限外レコードが含まれた場合は例外送出で全件ロールバック（All or Nothing）する（削除済みの不在 ID は冪等スキップ）。
- **マルチアカウント完全隔離**: 切替時に即座に前アカウントの `masterKey` 破棄・`clearQueryCache()`・`queryClient.invalidateQueries()` を実行して再ロック。
- **長期ログイン SSoT**: 本体（SSoT）はブラウザ Firebase Auth（LOCAL 永続性）。`session` Cookie は SSR 補助キャッシュであり、Cookie 切れ（14日）のみでログアウト扱いにしてはならない（自動ローリング延長 `refreshSessionCookie`）。拡張機能も Refresh Token のみを SSoT とし、ワンタイム Custom Token は交換後即破棄。
- **単一認証プロバイダー**: デプロイ環境ごとに信頼する Firebase プロジェクトは 1 つに限定（本番にステージングを混入禁止）。

## 3. 家族グループ & ライフサイクル

- **家族招待 (`familyInvites`)**: 招待コード（UUID）は `families._id` と分離し `expiresAt` 必須。期限切れ・`revokedAt` 済みは拒否。招待は申請権のみ付与し、管理者承認なしに参加させない。
- **家族移行 (`familyMigrations`)**: 2段階（`PREPARED` → クライアント DEK 再ラップ → `COMPLETED`）。`action === "join"` コミット時は有効な承認済み `joinRequests` を必須再検証・消費。
- **カスケード削除完全性**: レコード削除・退会時は必ず `cascadeDeleteRecord` 経由で `credentials` / `recordEditingSessions` / `viewLogs` を物理削除。最後の 1 人の退会時は孤立 `families` も削除。
- **メンバーキック & Export Vault**:
  - 共有レコード（`ownerType: "family"`）は家族資産として保護し、唯一の管理者だった場合は `reconcileAdminsOnLeave` で残存メンバーへ自動移譲。
  - 個人レコード持ち出し用に旧家族の**暗号化**マスターキー情報（KDF パラメータ含む）のみ `pendingExportVaults`（30日TTL）へ退避（平文非保持）。移行完了・手動破棄・Cron で確実削除。
  - キック時に当該アカウントの `joinRequests` を物理削除し、未完了 `familyMigrations` を即時 `EXPIRED` 化。
- **最後の管理者保護**: 家族内に最低 1 名の `admin` 必須（最後の管理者の降格・キック厳禁）。新規作成者は `admin`、招待参加者は `viewer` で初期化。

## 4. リカバリー（2段階復元）

- **コード非保存**: リカバリーコード平文はサーバー非保存（SHA-256 ハッシュのみ保持）。
- **2段階復元厳格性**: 第1段階（コードハッシュ＋メール6桁OTP: 10分/最大5回）→ 第2段階（ワンタイム `recoverySessions` 発行 → 再ラップ時に即時削除・再利用禁止）。
- **定数時間比較（CWE-208 / CWE-400 防止）**: ハッシュ・トークン・`CONVEX_INTERNAL_SECRET` の検証は必ず固定長（`FIXED_COMPARE_LENGTH = 256`）の `timingSafeEqual` を使用（`===` 禁止）。

## 5. フロントエンド機密非露出 & エラーハンドリング

- **ブラウザ `console.*` への生例外出力禁止**: components / hooks / routes / lib で `console.error(error)` 等による生例外・スタック出力厳禁（暗号鍵・トークン漏洩防止）。`catch (_error) {}` 等で安全に握る。
- **`toast.error` 生メッセージ露出禁止（CWE-209）**: `error.message` / `String(error)` の直接表示禁止。設計済み固定日本語メッセージのみ表示（エンドユーザー向けカスタムエラーの安全判定を除く）。
- **編集中自動ロックの境界**: 自動ロック時は `masterKey` を即破棄するが、編集中フォームの React ステートは破棄せず保持。暗号フィールド含む保存時のみ再アンロックを要求し、平文のみ更新はそのまま保存可能。

## 6. 設計原則（Single Source of Truth & KISS）

- 「念のため二重に保存・二重チェック」を完全禁止。責任所在（SSoT）を 1 つに断定・一本化する。

## 7. CI/CD・GitHub Actions & ビルド整合性

（詳細事例・対策は [`.ai/pitfalls/workflow-ci.md`](./pitfalls/workflow-ci.md) 参照）

- **コミット前静的検証**: `.github/workflows/*.yml` 変更時は `pnpm lint:workflows`（actionlint + shellcheck）エラー 0 件必須。アクション追加・更新時は `gh actions-lock` で `actions.lock` を同時同期。
- **シェル・インジェクション防護**: `jq --arg` 必須、`$GITHUB_OUTPUT` / `$GITHUB_STEP_SUMMARY` クォート必須、`run:` への `${{ github.* }}` 直接埋め込み禁止（ステップ `env:` 経由）、`curl` タイムアウト必須、`curl | bash` 禁止、シークレット送信先 `https://` 検証必須。
- **権限・環境分離**: `CONVEX_DEPLOY_KEY`（本番）と `CONVEX_STAGING_DEPLOY_KEY`（Staging/CI）を完全分離し fail-fast。本番デプロイは `refs/heads/main` 限定。`contents: write` 時は `persist-credentials: false`。`postinstall` 用ダミー環境変数は `Install dependencies` ステップに局所配置（Scoped Env）。
- **CI ゲート & ツール SSoT**: `fetch-depth: 0` で `check:knowledge` / `check:doc-sync --ci` を実行。CI Lint は副作用のない `pnpm check:ci`（ローカルは `pnpm check`）。Node/pnpm バージョンはルート `package.json`（`packageManager` / `devEngines`）＋ `pnpm/setup`（`install: false`）に一元化。
- **配布物・自動生成型**: 配布 ZIP にダミー環境変数流用禁止。Artifacts は展開ディレクトリ＋`include-hidden-files: true`（二重 ZIP 防止）。Playwright は公式 Docker コンテナ（`--ipc=host`）へ `package.json` 固定版を動的注入。`microcms.d.ts` は自動生成 SSoT（Biome 除外・CI `check:cms`）。`.cloudflare/types` は `.gitignore` 対象＋`turbo.json` `typegen` で先行生成。
