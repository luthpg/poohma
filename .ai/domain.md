# PoohMa Domain Models & Status Transitions

PoohMa の主要エンティティ関係・状態遷移・整合性ルール（DB スキーマ SSoT: `packages/backend/convex/schema.ts`）。

## 1. エンティティ相関 & カスケード削除

- **階層**: `FirebaseUser (userId)` 1:N `users (accountId)` N:1 `families (familyId)`
- **レコード系**: `users` 1:N `serviceRecords (ownerType: "user")` / `families` 1:N `serviceRecords (ownerType: "family", admins[])`
- **レコード従属**: `serviceRecords` 1:N `credentials (by_recordId)`, `recordEditingSessions (TTL 5m)`, `viewLogs (by_recordId_createdAt, TTL 180d)`
- **家族従属**: `families` 1:N `familyInvites`, `joinRequests`, `auditLogs (by_family_createdAt, TTL 3y)`
- **ユーザー従属**: `users` 1:N `extensionSyncCodes (TTL 30s)`, `pendingExportVaults (TTL 30d)`
- **カスケード削除**: レコード削除（単一・一括・退会・孤立掃除）は必ず `cascadeDeleteRecord` 経由で `serviceRecords`＋配下の `credentials` / `recordEditingSessions` / `viewLogs` を物理削除。

## 2. 主要ライフサイクル・状態遷移

### 2.1 家族招待 (`familyInvites`) & 参加申請 (`joinRequests`)

- **フロー**: 管理者発行（`createFamilyInvite`, UUID, TTL 15分〜30日, `revokeFamilyInvite` で手動失効可）→ 申請作成（`createJoinRequestWithInvite` → `pending`）→ 管理者承認（`approveJoinRequest` → `approved` & `user.familyId` 更新 → 家族パスコードで解除）または拒否/取消（`rejectJoinRequest` / `cancelJoinRequest` → `rejected`）。一般メンバーは招待の閲覧・発行不可、申請は一覧閲覧のみ。
- **キック時無効化**: `kickMember` 時は被除名アカウントの `joinRequests`（`accountId === targetUser._id`、旧形式は `accountId === undefined && userId === targetUser.userId`）を物理削除（同一 UID の別サブアカウント申請は保護）し、未完了 `familyMigrations` を即時 `EXPIRED` 化。`commitFamilyMigration`（`action === "join"`）でも有効な `approved` 申請を必須再検証・消費して無承認復帰を遮断。

### 2.2 家族移行 (`familyMigrations`)

- **フロー**: `prepareFamilyMigration` → `PREPARED`（対象レコードのスナップショット保持）→ クライアント DEK 再ラップ → `commitFamilyMigration` → `COMPLETED`（`familyId` 一括更新）。失敗系: `EXPIRED`（30分タイムアウト・Cron 回収）/ `ABORTED`（`abortFamilyMigration` 手動中断）。
- **`action`（必須）**: `"create"`（新規家族作成・操作者を `admin` 化）または `"join"`（既存家族参加・操作者を `viewer` 化＋承認済み申請を再検証・消費）。

### 2.3 リカバリー 2段階復元 (`recoveryOtps` / `recoverySessions`)

- **フロー**: `sendRecoveryOtp` → `recoveryOtps`（TTL 10分・最大5回試行、5回失敗で即削除）→ `verifyRecoveryOtpAndGetRecoveryData`（6桁メールOTP＋リカバリーコード照合成功で OTP 即削除 & `recoverySessions` 発行・TTL 10分）→ `redeemRecoveryAndRotatePasscode`（新パスコードで再ラップ、`recoverySessions` 即消費＋家族通知）。

### 2.4 メンバーキック & Export Vault (`pendingExportVaults`)

- **実行制約**: `kickMember`（`familyAdminMutation`）。自己キック・他アカウント指定・最後の管理者のキックは拒否。
- **分離と退避**: 共有レコード（`ownerType: "family"`）は旧家族に残留し `reconcileAdminsOnLeave` で管理者調停、被キック者の `familyId` を `undefined` 化＋通知メール送信。個人レコード持ち出し用に旧家族の `masterKeyEncrypted`, `masterKeyIv`, `masterKeySalt`, `kdfIterations`, `cryptoVersion` を `pendingExportVaults`（TTL 30日）へ原子的退避。
- **終了**: 旧パスコードでアンラップ後に新家族へ移行完了（`commitFamilyMigration`）、手動破棄（`abandonPendingExportVault`）、または 1時間ごと Cron（`cleanupExpiredExportVaultsInternal`）で物理削除。

### 2.5 同時編集セッション & 楽観的ロック (`recordEditingSessions`)

- **フロー**: `startEditingSession` → `ACTIVE`（30秒間隔 `heartbeatEditingSession` / `visibilitychange: visible` 更新）→ 保存（`updateRecord`, `revision + 1`）で自動削除 / 離脱（`endEditingSession`）で手動削除 / 5分途絶で自然失効（`getActiveEditors` 除外 → 1分間隔 Cron `cleanupExpiredEditingSessionsInternal` で物理削除）。
- **排他方針**: プレゼンスは Soft Advisory（編集ブロックせずデッドロック防止）。データ保全は `revision`（単調増加整数）の Hard Invariant で競合検知（`CONFLICT` → 最新読込または `force: true` 上書き保存）。

### 2.6 家族ロール (`familyRole`)

- **初期値**: 新規家族作成（`createFamily`）は `"admin"`、参加承認（`approveJoinRequest`）は `"viewer"`（`users.familyRole` は必須）。
- **変更・保護**: `updateMemberRole`（`familyAdminMutation`）で昇格・降格。家族内最低1名の `admin` を保証（最後の管理者の降格・キック厳禁）。

### 2.7 レコードアーカイブ (`isArchived`)

- **フロー**: 利用中（`isArchived: false`）↔ アーカイブ済み（`isArchived: true`, `archivedAt: epoch ms`、`archiveRecord` / `bulkArchiveRecords` / `unarchiveRecord` / `bulkUnarchiveRecords`）→ 完全削除（`deleteRecord` / `deleteRecords`）。
- **制約**: 実行は管理者（`isOwner` / `isAdmin`）のみ（UI では非管理者共有レコードを事前除外し、バックエンドの一括操作は1件でも権限外レコードが含まれれば例外送出で全件ロールバック、削除済みの不在 ID は冪等スキップ）。`by_family_isArchived` で高速抽出、監査ログ `RECORD_ARCHIVE` / `RECORD_UNARCHIVE` を記録。

## 3. 所有権モデル (`ownerType`) & アクセス権マトリクス

管理者判定（`isRecordAdmin`）は **ファミリー管理者（`familyRole === "admin"`）** または **個別管理者（`record.admins`）** の動的マージ ACL。全レコードで `ownerType`（`"user" | "family"`）設定済みのため、未設定フォールバック（`getEffectiveOwnerType` 等）は置かず `record.ownerType === "user"` で直接判定する。

| 操作                        | 個人 (`ownerType: "user"`)                     | 共有 (`ownerType: "family"`)                               |
| :-------------------------- | :--------------------------------------------- | :--------------------------------------------------------- |
| **閲覧・復号**              | 所有アカウント（`accountId === user._id`）のみ | 同一 Family 全メンバー（`viewer` 含む）                    |
| **編集・ヒント更新・削除**  | 所有アカウントのみ                             | レコード管理者のみ                                         |
| **共有解除・`admins` 変更** | 対象外                                         | レコード管理者のみ（ファミリー管理者は `admins` 追加不要） |

- **デフォルト共有設定 (`users.defaultOwnerType`)**: 作成時初期値 `"user"`。Web 新規登録（`/records/new`・拡張機能導線）と CSV 新規追加行（`OwnerType` 空欄/省略時）に適用。個別指定や既存更新行の維持は妨げない。

## 4. データ整合性・退会・引き継ぎ

- **レコード削除**: `deleteCredentialsForRecord` / `cascadeDeleteRecord` で従属データを完全削除。
- **ユーザー退会**: 残存メンバーあり → 個人レコードのみ削除し、共有レコードは `reconcileAdminsOnLeave` で調停して家族に残留。最後の1人 → 家族配下の全 `serviceRecords`, `credentials`, `joinRequests`, `familyInvites`, `families` を削除。
- **家族離脱**: 個人レコードは新マスターキーで再暗号化移行、共有レコードは残留＋管理者調停。
- **同一 email 再作成引き継ぎ (`users.syncUser`)**: `emailVerified: false` は拒否。同一 email・別 UID の既存データがある場合、旧 UID の `serviceRecords.userId`, `joinRequests`, `familyMigrations` を新 UID へ一括付け替え（`serviceRecords.accountId` は維持）。

## 5. レコード制約・バリデーション境界

UI・Zod・Convex・CSV で統一：`credentials` 最大 **10件**（`MAX_CREDENTIALS_PER_RECORD`）、`tags` 最大 **20個**（`MAX_TAGS_PER_RECORD`）、`title` / `titleReading` 最大 **255文字**、`memo` 最大 **10,000文字**、ヒント平文 最大 **2,000文字**、各タグ 最大 **50文字**、`icon` は `RECORD_ICON_KEYS` の16種プリセットまたは未設定（表示優先度: `icon` > `ogpImage`（読み込み失敗時フォールバック） > デフォルト `globe`、CSV `Icon` 列で入出力対象）。

## 6. お問い合わせ (`contacts`) & お知らせ (microCMS `info`)

- **`contacts`**: 認証不要の書き込み専用テーブル（`name`, `email`, `category`, `message` <=3000, `userId?`, `createdAt`, `status: UNREAD|READ|RESOLVED`）。
  - 乱用対策: Honeypot（`hpConfirm`）、`@convex-dev/rate-limiter`（1分5件回復/上限10）、同一メール直近10分3件制限（`by_email_createdAt`）、入力検証（name 1〜100, RFC email, message 5〜3000）。
  - 通知: `ctx.scheduler.runAfter(0, ...)` で `sendNotificationEmail`（宛先 `ADMIN_EMAIL` / fallback `RESEND_MAIL_FROM`, `ContactNotificationEmail`, `replyTo` 設定）。環境変数 `CONTACT_NOTIFY_EXCLUDED_CATEGORIES`（カンマ区切り）に一致する種別は DB 保存のみ行い Resend 即時通知をスキップする（管理画面 `/admin` では他カテゴリと同等に扱う）。インデックス: `by_createdAt`, `by_email_createdAt`, `by_status`。
- **お知らせ (`Info` / microCMS)**: 型は `packages/shared/microcms-typegen.config.ts` → `packages/shared/src/types/microcms.d.ts`（`@poohma/shared/microcms`）で共通化。`fetchNewsListServer`（最大20件、`-publishedAt,-createdAt`）/ `fetchNewsDetailServer`、`staleTime = 5分`（`NEWS_STALE_TIME`）。未読管理は `localStorage` の `poohma_last_read_news_time` と `published_at` 比較（`NewsBell` 開封時に更新）。

## 7. 監査ログ (`auditLogs`)

- **対象 action**: `RECORD_CREATE` / `RECORD_UPDATE` / `RECORD_DELETE` / `HINT_VIEW`（共有時は `familyId`、個人時は `targetAccountId`）、`SHARE_SETTING_CHANGED` / `ADMIN_CHANGED`（常に `familyId`）、`RECORD_ARCHIVE` / `RECORD_UNARCHIVE`。
- **保持・削除**: 3年保持（1095日、`viewLogs` は 180日）。24時間間隔 Cron（`cleanupOldAuditLogsInternal`）が `by_createdAt` で 100件ずつバッチ削除（上限到達時は `scheduler.runAfter(0, ...)` で再帰）。
- **表示・出力**: 操作時点の `actorDisplayName` を保存しつつ取得時（`getFamilyAuditLogs` / `getRecordAuditLogs`）に最新 `displayName` で上書き。`RecordAuditHistoryAccordion`（最大30件）、`FamilyAuditLogSection`、CSV 出力（`exportFamilyAuditLogs`, 全期間/年単位 JST, `sanitizeCsvValue`＋UTF-8 BOM）。`CredentialCard` 復号成功時に非同期 `logRecordHintView`（失敗しても UI 非影響）。

## 8. 安定ID (`stableId`) & CSV 差分突合

- **`stableId`**: `serviceRecords` / `credentials` に UUID v4 を `createRecord` / `importRecords` で自動付与（既存分はワンショットバックフィル済み）。インデックス: `by_family_stableId`, `by_stableId`, `by_recordId_stableId`。
- **差分インポート判定**: `CREATE`（`RecordId` 空/列なし → OGP・ふりがな補完、`OwnerType` 空欄時は `users.defaultOwnerType` 適用）/ `UPDATE`（`RecordId` 一致＋差分あり → 非空セルのみ更新）/ `SKIP`（全一致または全空セル → 既存維持）/ `ERROR`（存在しない `RecordId`・CSV 内重複・別レコードの `CredentialId`）。ヒント空欄時は暗号化・パスコード解除をスキップし既存暗号を維持。

## 9. デモファミリー環境と定期リセット

- **不変条件**: コホート間データ完全隔離、通常の手動承認フロー維持（デモ専用分岐をプロダクションへ入れない）、固定招待コード（`DEMO_INVITE_CODE`）を 2099年（`FAR_FUTURE_MS`）まで維持、GitHub Actions から `POST /resetDemoFamily`（`x-internal-secret` 定数時間比較）をリポジトリレス `curl` 実行。
- **リセット順序**: ① `force` 未指定時は削除処理の前に直近10分以内のクールダウンを判定し、該当時は削除せず終了 → ② `DEMO_FAMILY_ID` / `DEMO_ADMIN_USER_IDS` 照合でゲスト特定 → ③ 共有レコード＋デモ家族所属の全メンバー（管理者含む）の個人レコード全消去（`pendingExportVaults` は新規作成せず、ゲストのデモ家族由来の既存 `pendingExportVaults` も削除）→ ④ デモ家族の `viewLogs`（`familyId === DEMO_FAMILY_ID`）と、移行元または移行先がデモ家族のゲスト `familyMigrations` を削除 → ⑤ ゲストの `familyId` を `undefined` 化（メールなし）→ ⑥ `joinRequests` 整理（`approved`/`rejected` 全削除、`pending` は 48時間経過分のみ削除）→ ⑦ デモ家族・削除対象レコード・デモ管理者（他家族に紐づくログは除外）の `auditLogs` のみを削除 → ⑧ `demoRecords.json` から初期データ再投入 → ⑨ 固定以外の招待削除＆固定コード延長 → ⑩ リセット完了ログを1件記録。

## 10. メール通知設定 & 加入申請インジケーター

- **強制送信（オプトアウト不可）**: `recoveryOtp`, `newDeviceLogin`, `passcodeRotated`, `recoveryKitIssued`, `familyMigrationCompleted`, `memberKicked`, `accountDeleted`。
- **オプトアウト可（`users.emailNotificationSettings`, 既定 `true`）**: `notifyRecordChanges`, `notifyFamilyActivity`, `notifyDataExport`, `notifySecuritySettings`（未設定時 `true` フォールバック）。
- **未処理申請インジケーター**: `isFamilyAdmin` かつ `pending` 申請ありで、`AppHeader.tsx`（アバター右上のオレンジ `animate-ping` ドット）と `UserMenu.tsx`（「家族管理」横の件数バッジ）を表示。

## 11. スキーマ必須化（バックフィル完了済み）

ワンショット移行（`.ai/workflows/one-shot-migration.md`）完了済みのため、必須項目に `field ?? fallback` 等の防御コードを書かない（KISS）。

| テーブル              | 必須化フィールド                                                                       | 整合性ルール                                                                      |
| :-------------------- | :------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| `families`            | `masterKeyEncrypted`, `masterKeyIv`, `masterKeySalt`, `kdfIterations`, `cryptoVersion` | 作成時にアトミック初期化                                                          |
| `users`               | `createdAt`, `defaultOwnerType`, `familyRole`                                          | 作成時 `Date.now()` / `"user"` 初期化                                             |
| `serviceRecords`      | `familyId`, `sortKey`, `ownerType`, `admins`, `revision`, `updatedByAccountId`         | 変更系全 mutation で `updatedAt`, `revision + 1`, `updatedByAccountId` を同期更新 |
| `pendingExportVaults` | `kdfIterations`, `cryptoVersion`                                                       | キック時 Vault 生成で旧家族 KDF 退避                                              |
| `credentials`         | `stableId`                                                                             | 作成時に UUID v4 自動採番                                                         |

## 12. 拡張機能連携 (`extensionSyncCodes`) & ドメイン照合

- **フロー（Zero Token Exposure）**: Side Panel が `nonce`（UUID）生成 → `/auth/extension-sync?nonce=...` 起動 → Web が未認証時 `/login` 遷移・認証後 `issueSyncToken(nonce, customToken)` で `extensionSyncCodes`（TTL 30秒）発行 → `window.postMessage(nonce, code, theme)`（トークン非露出）→ Content Script（同一オリジン検証）→ Background へ `AUTH_SYNC_TOKEN` → `redeemSyncToken(nonce, code)`（Single-Use・即時物理削除）→ Firebase Auth REST API（`exchangeCustomToken`）で `idToken` / `refreshToken` 取得、`customToken` はストレージから即破棄し、`idToken` と `refreshToken`（長期セッション維持の SSoT）を `chrome.storage.local`（`TRUSTED_CONTEXTS`）へ保存（`setAuthSession`）。
- **暗号メタデータ同期 (`SYNC_SESSION_STATE`)**: アンロック・リフレッシュ・取得時に `extensionAuth.getSessionState` で最新 `family` メタデータを自動同期。`changes.family` 更新検知時は即座にインメモリ鍵破棄・再ロック。
- **ドメイン照合 & ID 入力補助 (`CONTENT_FILL_LOGIN_ID`)**: `rankRecordUrl` / `matchRecordUrl` / `isEligibleForIdFill` は `isCompatibleProtocol`（同一スキームおよび `http:` → `https:` セキュア昇格のみ許可、HTTPS 降格は遮断）と `tldts`（`allowPrivateDomains: true`）による同一 eTLD+1 境界を SSoT 共有。`www.` 正規化一致（`"exact"`）と同一 eTLD+1 関連サブドメイン一致（`"related"`, ポート一致必須）を許可、別ドメイン・Private Domain 越境・ポート不一致は `"none"` で遮断。さらに候補選択後のページ遷移（TOCTOU）を防ぐため、Content Script は入力直前に `window.location.href` と `message.recordUrl` を `matchRecordUrl`＋`isEligibleForIdFill` で再照合し、不一致の場合は入力を行わない。

## 13. インデックス優先原則

テーブル全件 `.collect()` 後の JS `.filter()` は禁止し、必ず `withIndex` で絞り込む。

- `users.by_createdAt`（直近登録集計）、`contacts.by_status`（ステータス別集計）、`serviceRecords.by_accountId_isArchived`（家族未所属アカウントのアーカイブ別取得）、`serviceRecords.by_family_isArchived`（家族所属のアーカイブ別取得）。
