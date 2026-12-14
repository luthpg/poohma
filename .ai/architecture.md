# PoohMa Architecture

## 1. Monorepo & Workspace Structure

本プロジェクトは **pnpm workspace + Turborepo** によるモノレポ構成。

```text
poohma/
├── apps/
│   ├── web/               # @poohma/web (TanStack Start フロントエンド & ブラウザE2E)
│   │   ├── src/           # UI, Routes, Hooks, Server Functions
│   │   ├── e2e/           # Playwright E2E シナリオ
│   │   └── tests/         # フロントエンド単体・ブラウザ暗号テスト
│   ├── extension/         # @poohma/extension (Chrome 拡張機能 Manifest V3: WXT + React 19)
│   │   ├── entrypoints/   # background, content, sidepanel, popup
│   │   ├── components/    # UIコンポーネント (Geist デザインシステム, Tailwind CSS v4)
│   │   └── lib/           # auth, messaging, passcode (共通暗号処理)
│   └── admin/             # @poohma/admin (管理者コンソール: TanStack Start + Cloudflare)
│       └── src/           # 管理画面 UI (漆黒 Obsidian テーマ, cmdk, KPI, お問い合わせ)
├── packages/
│   ├── backend/           # @poohma/backend (Convex BaaS バックエンド)
│   │   ├── convex/        # schema, functions, RLS, customBuilders, admin/
│   │   ├── docker-compose.local.yml # ローカル Self-hosted Convex Docker 構成
│   │   ├── scripts/       # setup-preview, setup-local-convex, stop-local-convex, export-demo-records
│   │   └── tests/         # バックエンド結合テスト (convex-test)
│   ├── crypto/            # @poohma/crypto (E2EE 暗号・KDF コア)
│   ├── shared/            # @poohma/shared (共通モジュール・部品)
│   │   └── src/           # schemas, url-safety, url-matcher, index-group, emails
│   └── knowledge-tools/   # @poohma/knowledge-tools (AI運用・品質ゲート)
├── workers/
│   └── backup/            # @poohma/backup (Cloudflare Workers + R2 定期自動バックアップ)
├── .docs/                 # 人間向けの正規仕様・設計書
├── .ai/                   # AI Agent向けの実践知識ベース
├── GEMINI.md              # 実行環境ルール・QA・Git・.ai/利用規約
├── biome.json             # 統一 Lint / Format 設定
├── turbo.json             # Turborepo パイプライン設定
└── package.json           # ルートスクリプト & オーケストレーション
```

### Workspaceの責務

| Workspace                  | 責務                                                                                                                                                          | 主要技術                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `apps/web`                 | メインWebアプリケーション（フロントエンド、SSR、Server Functions）                                                                                            | React 19, TanStack Start, TanStack Router, Tailwind CSS v4, shadcn/ui, Web Crypto API |
| `apps/extension`           | Chrome 拡張機能（閲覧中サイトのアカウント参照・パスコード解除・ヒント復号・自動入力支援）                                                                     | WXT, Manifest V3, React 19, Tailwind CSS v4, Web Crypto API                           |
| `apps/admin`               | 管理者コンソール（お問い合わせ対応、統計KPI、ユーザー/ファミリー照会、全6外接APIヘルス・Quota監視、Convex全環境合算リソース逼迫度モニタリング、システム監査） | React 19, TanStack Start, Cloudflare Workers/Vite Plugin, cmdk, Geist Fonts           |
| `packages/backend`         | Convex BaaS バックエンド（スキーマ、関数、RLS、admin API、Preview 構築、Local Convex Docker 実行）                                                            | Convex, convex-helpers, convex-test, Docker, TypeScript                               |
| `packages/crypto`          | Web Crypto API ベースの E2EE 暗号化・復号・DEK/MasterKey ラップ・PBKDF2 鍵導出コア                                                                            | Web Crypto API, TypeScript                                                            |
| `packages/shared`          | 共通バリデーションスキーマ、microCMS 自動生成スキーマ型（`@poohma/shared/microcms`）、URL検証（SSRF対策）、メール定義                                         | Zod, microcms-typegen, React Email, ipaddr.js, TypeScript                             |
| `packages/knowledge-tools` | AI開発支援、Doc-Sync、参照整合性検証ツール                                                                                                                    | TypeScript, simple-git                                                                |
| `workers/backup`           | Convex Cloud からの定期データエクスポートおよび Cloudflare R2 へのアーカイブ保存                                                                              | Cloudflare Workers, Cloudflare R2, Cloudflare CLI (cf), Vite, Fetch                   |

---

## 2. Frontend / Backend 構造

### Frontend (`apps/web/src`)

- **Routing**: TanStack Router によるファイルベースルーティング
  - `routes/(app)/`: 認証必須ルート（`dashboard.tsx`, `family.tsx`, `records/`, `settings/index.tsx`, `settings/bulk.tsx`, `recovery.tsx`）
  - `routes/(public)/`: 未認証公開ルート（`index.tsx` (LP), `login.tsx`, `usage.tsx`, `faq.tsx`, `news/index.tsx`, `news/$id.tsx`, `contact.tsx`, `terms-of-service.tsx`, `privacy-policy.tsx`, `auth.extension-sync.tsx`）
  - `routes/__root.tsx`: ルート共通レイアウト、認証コンテキスト（`beforeLoad` で `getAuthUser` 実行）、各種 Provider
- **Components & Code Splitting**:
  - `components/UserMenu.tsx`: 全画面共通のヘッダー・メニュー。初期バンドル軽量化のためCSVや仮想スクロールの重い依存を排除（92kB → 37kB）。
  - `components/bulk/`: 一括データ管理専用コンポーネント群（`CsvImportDropZone.tsx`, `CsvExportSection.tsx`, `CsvImportPreviewTable.tsx`）および `components/csvHelpDialog.tsx`。プレビューテーブルは `React.lazy` で遅延ロード。
- **State & Context**:
  - `AuthProvider`: Firebase Auth 状態管理
  - `AccountProvider`: 1 Firebase UID : N PoohMa Account のアクティブアカウント管理・切り替え
  - `PasscodeProvider`: E2EEマスターキーのインメモリ保持、ロック状態管理、誤入力バックオフ
- **Services (Server Functions)**:
  - `auth.functions.ts`: `syncUser`, `refreshSessionCookie`, `getAuthUser`, `logout`, `getCustomTokenFromSession`（Firebase Admin SDK とセッション Cookie 制御）
  - `firebase-admin.server.ts`: Firebase Admin 初期化・トークン検証
  - `cms.functions.ts` / `cms.server.ts`: microCMS 連携（FAQ/利用規約/お知らせ）
    - `packages/shared/microcms-typegen.config.ts` により管理APIからスキーマ型定義（`MainServiceSchema`, `Info`, `Faq`, `Legal`, `Categories`）を `packages/shared/src/types/microcms.d.ts`（`@poohma/shared/microcms`）に自動生成し、`createClient<MainServiceSchema>` で初期化
    - `fetchNewsListServer`, `fetchNewsDetailServer`: `info` エンドポイント（`Info` 型）でお知らせ一覧・詳細取得
  - `cms.queries.ts`: TanStack Query の `queryOptions` ラッパー（`cmsQueries.newsList()`, `cmsQueries.newsDetail(id)` 等）
- **Lib & Utils**:
  - `@poohma/crypto` (`packages/crypto/src/index.ts`): Web Crypto API による E2EE（AES-GCM, PBKDF2, DEK/MasterKey ラップ/アンラップ）
  - `apps/web/src/lib/biometric.ts`: WebAuthn PRF 拡張による生体認証連携
  - `apps/web/src/lib/recovery-kit.ts`: リカバリーキット発行・PDF 生成・2段階復元

### Backend (`packages/backend/convex`)

- `schema.ts`: データベーススキーマおよびインデックス定義
- `customBuilders.ts`: 認可レベル別 Convex クエリ/ミューテーションビルダー（`identityVerified*`, `authenticated*`, `familyBound*`, `familyAdmin*`, `recordAdmin*`, `resolveAccount`。複数アカウント所持ユーザーにおいて `accountId` 未指定時はデータ越境防止のため厳格にエラー送出）
- `rls.ts`: レコード単位のアクセス制御関数（`requireContentAccess`, `requireAdminAccess`, `getEffectiveFamilyRole`, `isRecordAdmin`, レガシー互換ヘルパー）
- `convex.config.ts`: Convex Components 設定（`@convex-dev/rate-limiter` の登録）
- `auditLogs.ts`: 監査ログ書き込みヘルパー（`logAuditEvent` 関数）および監査ログCSVエクスポート用クエリ（`exportFamilyAuditLogs`、年指定・全期間、JST期間計算、IDOR防止）。
- `records.ts`: サービスレコード CRUD、検索（半角・全角スペース区切りの複数単語による横断 AND 検索、NFKC正規化による表記揺れ吸収、読み仮名・URL・タグ名・メモ・ID横断検索）、タグ、一括操作（共有/解除/個別管理者一括設定 `bulkSetRecordAdmin`/一括アーカイブ `bulkArchiveRecords`/一括利用再開 `bulkUnarchiveRecords`）、アーカイブと利用再開（`archiveRecord`, `unarchiveRecord`, `archiveStatus` フィルター）、同時編集セッション管理（`recordEditingSessions`、1分cron上限500件バッチ自動削除）、`updateRecord` revision方式楽観的ロック競合防止（FR-REC-15）、**監査ログ記録**（RECORD_CREATE/UPDATE/DELETE/HINT_VIEW/SHARE_SETTING_CHANGED/ADMIN_CHANGED/RECORD_ARCHIVE/RECORD_UNARCHIVE → `auditLogs` テーブル）、`getFamilyAuditLogs`/`getRecordAuditLogs`/`getStaleRecords`、ページネーション対応クエリ（`getRecordsPaginated`）、監査ログ自動クリーンアップ（3年/1095日保持、閲覧ログは180日保持cron）
- `families.ts`: 家族グループ、家族招待（`familyInvites`）、参加申請（`joinRequests`、保留中申請取得 `getPendingRequests`）、家族移行（`familyMigrations`、action 必須化、参加コミット時の有効申請必須再検証・消費）、パスコードローテーション、メンバーロール変更（`updateMemberRole`）、メンバーキック・データ持ち出し（`pendingExportVaults`、キック時の対象アカウント参加申請物理削除・同一UID別アカウント申請保護・未完了移行の即時失効）
- `users.ts`: ユーザー同期、アカウント作成・切り替え・削除、メール通知設定更新（`updateEmailNotificationSettings`）、デフォルト共有設定更新（`updateDefaultOwnerType`）、ログイン履歴記録、SSR用ユーザー/アカウント（family暗号化メタデータ含む）取得
- `contacts.ts`: お問い合わせ受付（`createContact` mutation）、Honeypot スパム防御、多層レート制限（①Convex公式 `@convex-dev/rate-limiter` トークンバケット ＋ ②同一メール短時間連投制限 `by_email_createdAt`）、管理者メール通知（`sendNotificationEmail` internalAction、`ADMIN_EMAIL` 宛て Resend 送信、replyTo: 問い合わせ者メール）
- `extensionAuth.ts`: Chrome 拡張機能連携用の短命同期コード発行（`issueSyncToken`）・検証引き換え（`redeemSyncToken`、全サブアカウント一覧 `accounts`、家族暗号メタデータ、および `customToken` のバックチャネル返却、Zero Token Exposure、Single-Use即時物理削除）、拡張機能セッション暗号メタデータ同期（`getSessionState`、パスコード変更後のRe-wrap自動追従）、期限切れコード定期パージ（`cleanupExpiredSyncCodes`）
- `recovery.ts`: リカバリーキット検証、2段階復元（メールOTP発行・検証、マスターキー再ラップ）
- `actions.ts`: Node.js ランタイムでの外部連携（OGP取得、ふりがなAPI、Resend メール送信。環境変数 `DISABLE_EMAIL_DELIVERY=true` での外部配送スキップ対応）
- `http.ts`: 内部 HTTP エンドポイント（`getUserByFirebaseUid`、内部共有シークレット認証）
- `crons.ts`: 定期バッチジョブ（期限切れ編集セッション・移行データ・期限切れ Export Vault・家族招待・**古い監査ログ**のクリーンアップ）

---

## 3. 認証・認可アーキテクチャ

### 認証要素の責務分離（4層モデル）

| 認証要素                            | 役割                                     | 保持期間                          | 責務と位置付け                                                                                                                                                                         |
| ----------------------------------- | ---------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Firebase Auth**                   | 長期ログイン状態の本体                   | 数ヶ月単位（無期限）              | **Single Source of Truth**。IndexedDB + LocalStorage 永続化によりブラウザ側で長期間維持。拡張機能でも Refresh Token のみを保持して長期セッションを維持。                               |
| **Firebase ID Token**               | Convex バックエンドへの通信認証          | 1時間（SDK自動更新）              | Convex への WebSocket/HTTP 通信時に付与され、Convex 側 OIDC 検証で直接認証。                                                                                                           |
| **session Cookie**                  | SSR初期表示・Server Function用キャッシュ | 14日間（自動ローリング延長）      | サーバー側補助セッション。Cookie の期限切れのみでログアウト扱いにしてはならない。                                                                                                      |
| **Custom Token**                    | Client Auth 消失時・連携時のリカバリ     | 一時発行（1回限り）               | Web側ストレージ揮発時の再認証や、拡張機能初回連携時（Sync Code引き換え）の初期セッション確立にのみ一時利用。永続保存は禁止し即座に破棄。                                               |
| **poohma_active_account_id Cookie** | SSR時のアクティブアカウント同期          | 365日間（アカウント切替時に更新） | SSR初期表示でクライアントと同一のアカウント/家族コンテキストを確定・整合させる補助Cookie。ふとした利用時でもアカウント再選択を不要にし、端末上で直前の利用アカウントを長期間保持する。 |

### 認証フロー

```mermaid
flowchart TD
    classDef clientNode fill:#0284c7,stroke:#0369a1,stroke-width:2px,color:#ffffff;
    classDef serverNode fill:#334155,stroke:#1e293b,stroke-width:2px,color:#f8fafc;
    classDef convexNode fill:#d97706,stroke:#b45309,stroke-width:2px,color:#ffffff;
    classDef authNode fill:#7c3aed,stroke:#6d28d9,stroke-width:2px,color:#ffffff;

    Browser["💻 <b>ブラウザ (Client)</b><br/>Firebase Auth (LOCAL persistence)"]:::clientNode
    FirebaseAuth["🔑 <b>Google OAuth / Firebase Auth</b>"]:::authNode
    ServerFn["⚙️ <b>Server Function: syncUser</b><br/>(TanStack Start / Node)"]:::serverNode
    Convex["🔥 <b>Convex Cloud</b>"]:::convexNode

    Browser -->|"1. Google ログイン (signInWithRedirect)"| FirebaseAuth
    FirebaseAuth -->|"2. IDトークン取得 & LOCAL永続化"| Browser
    Browser -->|"3. syncUser へ IDトークン送信"| ServerFn
    ServerFn -->|"4. IDトークン検証 (Firebase Admin SDK)"| ServerFn
    ServerFn -->|"5. users.syncUser 実行"| Convex
    ServerFn -->|"6. session Cookie (14日間) 発行"| Browser
    Browser -->|"7. ConvexProviderWithAuth 経由で IDトークン送信"| Convex
    Convex -->|"8. auth.config.ts に基づき IDトークンを直接検証"| Convex
    Browser -.->|"9. トークン更新時に session Cookie を自動ローリング延長"| ServerFn
```

### 認可階層（Convex customBuilders）

1. `identityVerifiedQuery / Mutation`: Firebase Identity の存在のみを検証（新規ユーザー登録等）
2. `authenticatedQuery / Mutation`: Identity 検証 + `resolveAccount` によるアカウント所有権チェック（IDOR 防止）
3. `familyBoundQuery / Mutation`: 上記 + 対象アカウントが家族グループ（`familyId`）に所属していることを強制
4. `familyAdminQuery / Mutation`: 上記 + 対象アカウントがファミリー管理者（`familyRole === "admin"`）であることを強制（家族設定・招待管理・パスコード変更・リカバリーキット・キック・監査ログ等の管理者専権保護）
5. `recordAdminMutation`: `familyBound` + 対象レコードが存在し管理者アクセス権（`requireAdminAccess`）を満たすことを検証
6. `systemAdminQuery / Mutation / Action`: システム管理者専権保護。Firebase 認証済み + メール確認済み（`emailVerified === true`） + `ADMIN_EMAILS` ホワイトリスト合致を厳格検証（お問い合わせ管理、全体KPI、ユーザー/ファミリー照会、microCMS管理、全6外接APIヘルス/Quota監視、Convex全環境合算Database I/O・月間関数実行数監視、デモ環境手動リセット等。※E2EE不変条件によりパスワードヒント等の秘密情報はシステム管理者でも復号・閲覧不可）

---

## 4. E2EE（暗号化）アーキテクチャ

### 鍵階層（エンベロープ暗号化）

```mermaid
flowchart TD
    classDef inputNode fill:#4338ca,stroke:#3730a3,stroke-width:2px,color:#ffffff;
    classDef derivedNode fill:#0284c7,stroke:#0369a1,stroke-width:2px,color:#ffffff;
    classDef masterNode fill:#d97706,stroke:#b45309,stroke-width:2px,color:#ffffff;
    classDef dekNode fill:#059669,stroke:#047857,stroke-width:2px,color:#ffffff;
    classDef hintNode fill:#e11d48,stroke:#be123c,stroke-width:2px,color:#ffffff;

    Passcode["🔑 <b>家族パスコード</b><br/>(ユーザー記憶 / サーバー非保存)"]:::inputNode
    PasscodeKey["🛡️ <b>パスコード導出鍵</b><br/>(AES-GCM 256)"]:::derivedNode
    MasterKey["🏛️ <b>マスターキー</b><br/>(家族共通, AES-GCM 256)"]:::masterNode
    DEK["📄 <b>DEK (Data Encryption Key)</b><br/>(認証情報1件ごと, AES-GCM 256)<br/>credentials.passwordHintDekEncrypted<br/>credentials.passwordHintDekIv"]:::dekNode
    EncryptedHint["🔒 <b>暗号化パスワードヒント</b><br/>credentials.passwordHint<br/>credentials.passwordHintIv"]:::hintNode

    Passcode -->|"PBKDF2 (SHA-256, families.kdfIterations, families.masterKeySalt)"| PasscodeKey
    PasscodeKey -->|"unwrapKey (families.masterKeyEncrypted)"| MasterKey
    MasterKey -->|"wrapKey / unwrapKey"| DEK
    DEK -->|"encrypt / decrypt"| EncryptedHint
```

### 生体認証（WebAuthn PRF拡張）の正確な位置づけ

> [!IMPORTANT]
> **WebAuthn PRF 拡張は「家族パスコードのローカル保管（平文パスコードの暗号化保存）」にのみ使用される。**
> 認証処理やマスターキーの導出・バイパスには直接関与しない。
> PRF 出力鍵でローカルに暗号化保存された家族パスコードを復号し、得られたパスコードを通常の `unlock(passcode)` フロー（PBKDF2 鍵導出以降）に入力してマスターキーを展開する。

---

## 5. 主要な Source of Truth

| 領域                            | Source of Truth                                                                                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DB スキーマ・インデックス       | `packages/backend/convex/schema.ts`                                                                                                                            |
| Convex 認証・認可基盤           | `packages/backend/convex/customBuilders.ts`                                                                                                                    |
| レコード単位アクセス制御 (RLS)  | `packages/backend/convex/rls.ts`                                                                                                                               |
| E2EE 暗号化・鍵導出アルゴリズム | `packages/crypto/src/index.ts`                                                                                                                                 |
| 脅威モデル・セキュリティ境界    | `.docs/security/threat-model.md`                                                                                                                               |
| 人間向け正規仕様・詳細設計      | `.docs/requirements.md`, `.docs/code-design.md`                                                                                                                |
| E2E テスト・自動テスト戦略      | `.docs/code-design.md`, `.ai/testing.md`                                                                                                                       |
| microCMS コンテンツスキーマ型   | `packages/shared/src/types/microcms.d.ts` (`microcms-typegen` 自動生成)                                                                                        |
| Cloudflare Workers 設定・型定義 | `apps/admin/cloudflare.config.ts`, `workers/backup/cloudflare.config.ts`（`cf workers types` で `.cloudflare/types/index.d.ts` を自動生成・`.gitignore` 対象） |

---

## 6. 変更時に関連確認が必要な領域

- **DB スキーマ変更時**:
  - `packages/backend/convex/schema.ts` 変更後、必ず `pnpm convex:sync`（または `pnpm convex:codegen`）を実行して `_generated/` を最新化した後、 `pnpm check` でフォーマット
  - 影響を受ける Convex 関数（`records.ts`, `families.ts`, `users.ts` 等）およびフロントエンドの型参照
  - `.docs/code-design.md` の DB スキーマ表の更新要否
- **所有権・アクセス制御変更時**:
  - `packages/backend/convex/rls.ts`, `packages/backend/convex/customBuilders.ts`, `packages/backend/convex/records.ts`
  - `.docs/security/threat-model.md` の脅威シナリオ（T6, T8）との整合性確認
- **E2EE / 暗号パラメータ変更時**:
  - `packages/crypto/src/index.ts`（`KDF_VERSIONS` への追記、既存パラメータの不変性維持）
  - リカバリーキット（`recovery-kit.ts`, `recovery.ts`）への波及確認
- **認証・セッション変更時**:
  - `apps/web/src/services/auth.functions.ts`, `firebase-admin.server.ts`, `useConvexFirebaseAuth.ts`, `AccountProvider.tsx`
- **microCMS スキーマ変更時**:
  - 管理画面で API スキーマを変更した際は、`pnpm run typegen:cms` を実行して `packages/shared/src/types/microcms.d.ts` を再生成し、`pnpm run check:cms` で整合性を検証する（自動生成ファイルは Biome フォーマット対象外とする）
- **Cloudflare Workers 設定（`cloudflare.config.ts`）変更時**:
  - `apps/admin/cloudflare.config.ts` または `workers/backup/cloudflare.config.ts` を変更した際は、`pnpm run typegen:cf`（各パッケージの `cf workers types`）で `.cloudflare/types/index.d.ts` を再生成する
  - `.cloudflare/` は `.gitignore` 対象であり Git 管理しないため、CI およびローカルの `pnpm typecheck` / `pnpm build` 実行時は `turbo.json` の `dependsOn: ["typegen", ...]` により自動で先行生成される
