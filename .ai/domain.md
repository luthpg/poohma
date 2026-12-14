# PoohMa Domain Models & Status Transitions

PoohMa における主要ドメインエンティティの関係性、ライフサイクル、状態遷移ルールを整理する。
※ DB スキーマおよびテーブル定義の実装（Source of Truth）は `packages/backend/convex/schema.ts` に配置されています。

---

## 1. エンティティ相関図 (Entity Relationships)

```mermaid
flowchart TD
    FirebaseUser["Firebase User (userId)"] -->|"1:N"| PoohMaAccount["PoohMa Account (users._id)"]
    PoohMaAccount -->|"N:1 (familyId)"| Family["Family (families._id)"]
    
    PoohMaAccount -->|"1:N owner"| RecUser["serviceRecords (ownerType: user)"]
    PoohMaAccount -.->|"1:N admin"| RecFamily["serviceRecords (ownerType: family)"]
    PoohMaAccount -->|"1:N editor"| EditSession["recordEditingSessions (TTL 5m)"]
    
    RecUser -->|"1:N"| CredsUser["credentials (by_recordId)"]
    RecFamily -->|"1:N"| CredsFamily["credentials (by_recordId)"]
    RecUser -->|"1:N"| EditSession
    RecFamily -->|"1:N"| EditSession
    RecUser -->|"1:N"| ViewLogsUser["viewLogs (by_recordId_createdAt)"]
    RecFamily -->|"1:N"| ViewLogsFamily["viewLogs (by_recordId_createdAt)"]
    
    Family -->|"1:N scope"| RecFamily
    Family -->|"1:N"| Invites["familyInvites"]
    Family -->|"1:N"| JoinReqs["joinRequests"]
    Family -->|"1:N"| AuditLog["auditLogs (by_family_createdAt, TTL 3y)"]
    PoohMaAccount -.->|"actor"| AuditLog
    RecUser -.->|"optional ref"| AuditLog
    RecFamily -.->|"optional ref"| AuditLog

    PoohMaAccount -->|"1:N"| SyncCodes["extensionSyncCodes (TTL 30s)"]
```

> **カスケード削除の完全性**: レコード削除（単一・一括・退会・孤立共有レコード掃除）の際は、共通ヘルパー `cascadeDeleteRecord` により、`serviceRecords` と共に紐づく `credentials`, `recordEditingSessions`, `viewLogs` が完全に一括削除されます。

---

## 2. 状態遷移とライフサイクル (State Transitions)

### 2.1 家族招待 (`familyInvites`) と参加申請 (`joinRequests`) のライフサイクル

```mermaid
flowchart TD
    Issue["ファミリー管理者が招待コード発行<br/>(familyInvites: UUID, TTL)"]
    Issue -->|"期限切れ / 手動失効 (revokedAt)"| Invalid["無効化 (申請不可)"]
    Issue -->|"有効な招待コードを共有"| Apply["申請者が参加申請を作成<br/>(joinRequests: pending)"]
    
    Apply --> Pending["pending"]
    Pending -->|"ファミリー管理者が承認 (approveJoinRequest)"| Approved["approved<br/>(user.familyId 更新)"]
    Pending -->|"ファミリー管理者が拒否 / 申請者が取り下げ"| Rejected["rejected<br/>(アクセス権なし)"]
    
    Approved --> Unlock["家族パスコード入力でマスターキー解除"]
```

- **招待コード発行**: ファミリー管理者（`familyAdminMutation`）が有効期限（15分〜30日）を指定して発行（`createFamilyInvite`）。いつでも手動失効（`revokeFamilyInvite`）可能。一般メンバーには閲覧・発行を制限（UI上は静的スケルトン＋中央オーバーレイマスク）。
- **参加申請トリガー**: 申請者が有効な招待コード（リンク/QR）を入力して申請を作成（`createJoinRequestWithInvite`）。
- **承認時**: ファミリー管理者（`familyAdminMutation`）が承認（`approveJoinRequest`）すると、対象アカウントの `user.familyId` が更新され、申請者に通知（一般メンバーは一覧確認のみ可能）。
- **拒否・取り下げ時**: ファミリー管理者による拒否（`rejectJoinRequest`）または申請者自身によるキャンセル（`cancelJoinRequest`）により `rejected` となり、家族へのアクセス権は付与されない。
- **参加完了後**: 申請者は家族パスコードを入力してマスターキーをロック解除し、家族内での利用を開始する。
- **除名（キック）時の無効化**: メンバー除名（`kickMember`）実行時は、当該家族に対する被除名アカウントの参加申請（`accountId === targetUser._id`、または旧形式の `accountId === undefined` かつ `userId === targetUser.userId`）を DB から物理削除し（同一 Firebase UID を持つ別サブアカウントの有効な申請は誤削除から保護）、進行中の未完了家族移行（`familyMigrations`）を即座に `EXPIRED` に失効させる。また、家族移行確定時（`commitFamilyMigration`）にも `action === "join"` の場合は現在有効な承認済み申請が存在することを必須再検証して消費し、除名後の無承認復帰を完全に遮断する。

---

### 2.2 家族移行トランザクション (`familyMigrations`)

```mermaid
flowchart TD
    Start["ユーザーが移行を開始 (prepareFamilyMigration)"] --> Prepared["PREPARED<br/>(移行対象レコードのスナップショット保持)"]
    Prepared -->|"30分タイムアウト / クリーンアップ"| Expired["EXPIRED"]
    Prepared -->|"手動中断 (abortFamilyMigration)"| Aborted["ABORTED"]
    Prepared -->|"クライアント側でDEK再ラップ完了<br/>(commitFamilyMigration)"| Completed["COMPLETED<br/>(所属家族・全レコードのfamilyId一括更新)"]
```

- **ステータス**:
  - `PREPARED`: 移行準備完了。移行対象のレコード一覧とスナップショットを保持。
  - `COMPLETED`: 再暗号化データの保存と `familyId` の付け替えが正常完了。
  - `EXPIRED`: 30 分以内に完了せず失効（Crons による定期クリーンアップ対象）。
  - `ABORTED`: ユーザーによる手動中断。
- **アクション種別 (`action`)**:
  - スキーマ（`packages/backend/convex/schema.ts`）にて必須化（`v.union(v.literal("create"), v.literal("join"))`）。
  - `create`: 新規家族グループの作成に伴う移行。コミット時に操作者を管理者（`admin`）として設定。
  - `join`: 既存家族グループへの参加に伴う移行。コミット時に操作者を一般メンバー（`viewer`）として設定し、有効な承認済み参加申請の存在を必須検証して消費。

---

### 2.3 リカバリー 2 段階復元 (`recoveryOtps` / `recoverySessions`)

```mermaid
flowchart TD
    Req["1. 復元要求 (sendRecoveryOtp)"] --> OtpIssued["recoveryOtps 発行<br/>(有効期限10分, 最大5回試行)"]
    OtpIssued --> Verify["2. メールOTP (6桁) + リカバリーコード照合<br/>(verifyRecoveryOtpAndGetRecoveryData)"]
    
    Verify -->|"試行失敗 (< 5回)"| Retry["attempts 加算"] --> Verify
    Verify -->|"試行失敗 (>= 5回)"| Fail["recoveryOtps 削除 (失効・やり直し)"]
    
    Verify -->|"照合成功"| SessionIssued["3. OTP即時削除 + recoverySessions 発行<br/>(短命な認可セッショントークン, 有効期限10分)"]
    SessionIssued --> Rotate["4. 新パスコードでマスターキー再ラップ<br/>(redeemRecoveryAndRotatePasscode)"]
    Rotate --> Consumed["5. recoverySessions 即時消費 (削除)<br/>+ 家族メンバーへ通知"]
```

---

### 2.4 メンバーキックと Export Vault (`pendingExportVaults`) のライフサイクル

```mermaid
flowchart TD
    Kick["ファミリー管理者がメンバー除名実行 (kickMember)"] --> VaultCreated["pendingExportVaults 作成<br/>(旧MasterKey暗号文, TTL 30日)"]
    Kick --> FamilyCleared["被除名者の familyId を未設定（undefined）にクリア<br/>+ 共有レコード管理者調停 (reconcileAdminsOnLeave)<br/>+ 通知メール送信"]
    
    VaultCreated -->|"被除名者が旧パスコード入力<br/>(クライアントで旧MasterKeyアンラップ)"| Unlocked["移行準備完了<br/>(vaultUnlockedKey 保持)"]
    Unlocked -->|"新家族作成 / 参加時<br/>(commitFamilyMigration)"| Migrated["個人レコード (ownerType: user) のみDEK再ラップ<br/>+ pendingExportVaults 物理削除"]
    
    VaultCreated -->|"被除名者がデータ破棄を選択<br/>(abandonPendingExportVault)"| Abandoned["pendingExportVaults 物理削除<br/>(個人データは新家族へ持ち出さず破棄)"]
    VaultCreated -->|"30日タイムアウト / クローンジョブ<br/>(cleanupExpiredExportVaultsInternal)"| ExpiredVault["EXPIRED (物理削除)"]
```

- **キック実行**: ファミリー管理者が他メンバーを除名（`kickMember`、`familyAdminMutation`）。自己キック、別アカウントの指定、および家族内最後の管理者のキックは拒否。
- **データ分離**: 共有レコード（`ownerType: "family"`）は旧家族資産として残り、被キックユーザーの `familyId` を即時クリア。管理者であった場合は `reconcileAdminsOnLeave` で残存メンバーへ調停。
- **Export Vault 退避**: 個人レコード（`ownerType: "user"`）の持ち出しを可能にするため、旧家族の `masterKeyEncrypted`, `masterKeyIv`, `masterKeySalt`, `kdfIterations`, `cryptoVersion` を `pendingExportVaults` へ原子的に退避。
- **持ち出し完了または破棄**: 被キックユーザーが旧パスコードでアンラップして新家族へ持ち出し完了（`commitFamilyMigration`）するか、手動破棄（`abandonPendingExportVault`）、または 30日経過による自動クリーンアップ（1時間ごとの Cron）によって Vault は物理削除される。

---

### 2.5 レコード同時編集セッションと排他制御 (`recordEditingSessions` / FR-REC-15)

```mermaid
flowchart TD
    Open["編集画面を開く (startEditingSession)"] --> Active["ACTIVE<br/>(ハートビート送信: 30秒間隔)"]
    Active -->|"ハートビート更新 (heartbeatEditingSession)<br/>/ タブ復帰 (visibilitychange: visible)"| Active
    
    Active -->|"正常保存 (updateRecord 成功: revision + 1)"| Cleaned["セッション自動削除 (保存完了)"]
    Active -->|"キャンセル / 画面離脱 (endEditingSession)"| CleanedManual["セッション手動削除"]
    Active -->|"離席・タスクキル (ハートビート途絶 5分超過)"| ExpiredSession["自然失効<br/>(クエリ getActiveEditors から除外)"]
    ExpiredSession -->|"1分間隔 cron (cleanupExpiredEditingSessionsInternal)"| Purged["DB物理削除 (定期クリーンアップ)"]
    
    Active -.->|"保存時: 他者の先行更新検知<br/>(record.revision !== 手元のrevision)"| Conflict["CONFLICT エラー<br/>(競合解決ダイアログ表示)"]
    Conflict -->|"最新の内容を読み込む"| Reload["最新化 & 編集終了"]
    Conflict -->|"上書き保存する (force: true)"| ForceSave["強制保存実行 & セッション削除"]
```

- **プレゼンス（Soft Advisory）**: 編集セッションは他者の編集を一切ブロックせず、注意喚起のみを行う。誰かが開きっぱなしで放置しても家族が編集不能になるデッドロックを防止。放置された期限切れセッションは1分cronで物理削除される。
- **データ保全（Hard Invariant）**: 最終防衛線として `revision`（単調増加整数）の楽観的ロック検証により、無警告の先行データ上書きを確実に遮断。

---

### 2.6 家族ロール（`familyRole`）のライフサイクル

```mermaid
flowchart TD
    CreateFam["家族グループ新規作成 (createFamily)"] --> AdminRole["作成者: familyRole = 'admin'<br/>(ファミリー管理者)"]
    JoinFam["家族参加申請承認 (approveJoinRequest)"] --> ViewerRole["新規参加者: familyRole = 'viewer'<br/>(メンバー)"]
    
    AdminRole -->|"updateMemberRole (降格)"| ViewerRole
    ViewerRole -->|"updateMemberRole (昇格)"| AdminRole
    
    AdminRole -.->|"最後の1人の管理者を降格しようとした場合"| BlockDemote["BLOCK (最低1名の管理者を保持)"]
    AdminRole -.->|"最後の1人の管理者をキックしようとした場合"| BlockKick["BLOCK (最後の管理者のキック不可)"]
```

- **初期付与**: 家族を新規作成したアカウントは `"admin"`、招待承認で新規参加したアカウントは安全のため `"viewer"` となる。バックフィル完了に伴い `users.familyRole` は必須フィールド。
- **権限昇格・降格**: ファミリー管理者のみが他メンバーのロールを変更できる（`updateMemberRole`、`familyAdminMutation`）。
- **最後の管理者保護**: 家族内に最低1名のファミリー管理者（`admin`）が存在することを必須とし、最後の管理者の降格およびキックはサーバー側で厳格に拒否する。

---

## 3. レコード所有権モデルとアクセス権マトリクス

管理者判定（`isRecordAdmin`）は、**ファミリー管理者（`familyRole === "admin"`）** または **対象レコードの `admins` 配列に含まれる個別管理者** のいずれかを満たす場合に成立する（動的マージ ACL）。

| 操作                             | 個人レコード (`ownerType: "user"`)             | 共有レコード (`ownerType: "family"`)                                               |
| -------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| **閲覧・復号**                   | 所有アカウント (`accountId === user._id`) のみ | 同一 Family に所属する全メンバー（`viewer` 含む）                                  |
| **編集 (タイトル/メモ/タグ等)**  | 所有アカウントのみ                             | レコード管理者（ファミリー管理者または個別管理者）のみ                             |
| **ヒント更新 (DEK再暗号化)**     | 所有アカウントのみ                             | レコード管理者（ファミリー管理者または個別管理者）のみ                             |
| **共有解除 (個人へ戻す)**        | 対象外                                         | レコード管理者のみ                                                                 |
| **管理者変更 (admins追加/解除)** | 対象外                                         | レコード管理者のみ（ファミリー管理者は全レコード管理権限を持つためadmins追加不要） |
| **削除**                         | 所有アカウントのみ                             | レコード管理者のみ                                                                 |

---

## 4. データ整合性・カスケード削除ルール

- **レコード削除時**:
  - 親レコード（`serviceRecords`）削除時、または一括削除（`deleteRecords`）時、紐づくすべての `credentials` が `deleteCredentialsForRecord` ヘルパーによりカスケード削除される。
- **ユーザー退会時**:
  - 家族に残存メンバーがいる場合、退会者の個人レコード（`ownerType: "user"`）およびその配下の `credentials` のみを削除する。共有レコード（`ownerType: "family"`）は元の家族に残し、`reconcileAdminsOnLeave` により残存メンバーへ管理権限を調整する。
  - 退会者が家族グループの最後の 1 人である場合、その家族に紐づく全 `serviceRecords`、配下の全 `credentials`、参加申請（`joinRequests`）、招待（`familyInvites`）、および `families` レコードを削除する。
- **家族離脱時**:
  - 家族移行トランザクションの対象となる個人レコード（`ownerType: "user"`）とその `credentials` は、新マスターキーで再暗号化されて移行先へ引き継がれる。
  - 共有レコード（`ownerType: "family"`）は元の家族グループに残留する。離脱者がレコード管理者である場合、`reconcileAdminsOnLeave` が残存する家族メンバーの管理権限を調整する。
- **メンバーキック時**:
  - 被キックユーザーの個人レコード（`ownerType: "user"`）は削除されず、旧家族の暗号化マスターキー情報が `pendingExportVaults`（30日TTL）に退避され、新家族への移行（再暗号化）に備える。
  - 共有レコード（`ownerType: "family"`）は元の家族グループに残留し、被キックユーザーがレコード管理者である場合は `reconcileAdminsOnLeave` が残存メンバーの管理権限を自動調停する。
  - 移行完了時（`commitFamilyMigration`）またはユーザーによる手動破棄（`abandonPendingExportVault`）時に、`pendingExportVaults` は物理削除される。
- **同一 email アカウント再作成時のデータ引き継ぎ（`users.syncUser`）**:
  - メールアドレス未確認（`emailVerified: false`）の場合はエラーを送出して同期を拒否する。
  - 同一 email かつ別 UID の既存データが存在する場合、旧 UID の `serviceRecords.userId`、家族参加申請（`joinRequests`）、および家族移行データ（`familyMigrations`）を新 UID へ一括付け替えて引き継ぐ（所有権を示す `serviceRecords.accountId` は維持される）。

---

### 2.7 サービスレコードのアーカイブ（論理削除）と利用再開 (`isArchived` / Issue #154)

```mermaid
flowchart TD
    Active["利用中 (isArchived: false)<br/>通常の一覧・検索・クイックフィルターに表示"]
    Active -->|"アーカイブ実行 (archiveRecord / bulkArchiveRecords)<br/>※管理者権限必須"| Archived["アーカイブ済み (isArchived: true, archivedAt: epoch ms)<br/>専用のアーカイブ一覧へ退避 (利用中一覧から非表示)"]
    Archived -->|"利用再開 (unarchiveRecord / bulkUnarchiveRecords)<br/>※管理者権限必須"| Active
    Active -->|"完全削除 (deleteRecord / deleteRecords)<br/>※コンボボタン展開メニューから実行"| Deleted["完全削除 (DB物理削除 & 関連credentials削除)"]
    Archived -->|"完全削除 (deleteRecord / deleteRecords)"| Deleted
```

- **状態定義**:
  - `利用中`: `isArchived === false`。通常一覧に表示される。
  - `アーカイブ`: `isArchived === true`、`archivedAt: number`（退避日時）。利用中一覧からは非表示になり、「アーカイブ」表示フィルターから閲覧・利用再開可能。
- **権限境界**:
  - アーカイブおよび利用再開の実行は、対象レコードの編集権限を持つ管理者（`isOwner` または `isAdmin`）に限定（非管理者共有レコードは一括操作時も除外アラートを表示）。
- **インデックス最適化**:
  - `serviceRecords` テーブルに複合インデックス `by_family_isArchived: ["familyId", "isArchived"]` を配置し、家族スコープごとの高速なフィルタリング・ページネーションを保証。
- **監査ログ**:
  - 状態変更時に `RECORD_ARCHIVE` / `RECORD_UNARCHIVE` の監査ログを記録。

---

## 5. レコード制約・バリデーション境界 (Constraints & Limits)

巨大ドキュメント生成防止およびUI・DB・CSVインポート間の整合性担保のため、以下の制約を設けている。

- **認証情報項目数 (`credentials`)**: 最大 10 件 (`MAX_CREDENTIALS_PER_RECORD = 10`)
  - UI追加制御、Zodスキーマ、Convexミューテーション、CSVエクスポート・インポートの列定義（1〜10）で統一。
- **タグ数 (`tags`)**: 最大 20 個 (`MAX_TAGS_PER_RECORD = 20`)
  - UI入力制御、Zodスキーマ、Convex一括更新（`bulkUpdateRecords`）、CSVインポートで統一。
- **文字数上限**:
  - タイトル (`title`): 最大 255 文字（必須）
  - 読み仮名 (`titleReading`): 最大 255 文字
  - メモ (`memo`): 最大 10,000 文字
  - パスワードヒント平文: 最大 2,000 文字
  - 各タグ文字列: 最大 50 文字

---

## 6. お問い合わせ (`contacts`) エンティティ

`contacts` テーブルはユーザーからのお問い合わせを格納する単純な書き込み専用テーブル。アクセス制御は不要（認証不要で送信可能）で、読み取りは管理者運用のみを想定。

| フィールド  | 型                           | 説明                                 |
| ----------- | ---------------------------- | ------------------------------------ |
| `name`      | string                       | 送信者名                             |
| `email`     | string                       | 送信者メールアドレス                 |
| `category`  | string                       | お問い合わせ種別                     |
| `message`   | string                       | 本文（最大3000文字）                 |
| `userId`    | string?                      | Firebase UID（ログイン中の場合のみ） |
| `createdAt` | number                       | 送信日時（Unix ms）                  |
| `status`    | `UNREAD`\|`READ`\|`RESOLVED` | 管理ステータス（初期値: `UNREAD`）   |
- **スパム・乱用対策**:
  - **Honeypot**: 非表示フィールド（`hpConfirm`）による単純ボット排除
  - **グローバル/バースト制限**: Convex公式 `@convex-dev/rate-limiter` によるトークンバケット制限（1分間に最大5件回復、キャパシティ10件）
  - **同一メール短時間連投制限**: `by_email_createdAt` インデックスにより直近10分間で3件以上の同一メール送信をブロック
  - **入力バリデーション**: 厳格な型検証（お名前1〜100文字、メールRFC準拠、メッセージ5〜3000文字）
- **メール通知**: `createContact` 成功後、`ctx.scheduler.runAfter(0, ...)` で `sendNotificationEmail` internalAction を非同期実行。`ADMIN_EMAIL`（フォールバック: `RESEND_MAIL_FROM`）宛てに `ContactNotificationEmail` テンプレートで通知。`replyTo` に問い合わせ者メールを設定。
- **インデックス**: `by_createdAt`（管理一覧ソート用）、`by_email_createdAt`（メール別短時間レート制限用）

---

## 7. お知らせ (`Info`) - microCMS `info` エンドポイント

お知らせ・FAQ・利用規約はConvexではなくmicroCMSで管理。型定義は `packages/shared/microcms-typegen.config.ts` に基づき `microcms-typegen` が `packages/shared/src/types/microcms.d.ts`（`MainServiceSchema`, `Info`, `Faq`, `Legal`, `Categories`）へ自動生成し、`@poohma/shared/microcms` として `@poohma/web`・`@poohma/backend`・`@poohma/admin` の全ワークスペースで共通利用する。

| フィールド     | 型                                                | 説明                               |
| -------------- | ------------------------------------------------- | ---------------------------------- |
| `id`           | string                                            | microCMS コンテンツID              |
| `slug`         | string                                            | URLスラッグ                        |
| `title`        | string                                            | お知らせタイトル                   |
| `content`      | string                                            | リッチテキスト（HTML文字列）       |
| `published_at` | string                                            | カスタム公開日時フィールド（必須） |
| `thumbnail`    | `MicroCMSImage` (`{url, width?, height?, alt?}`)? | サムネイル画像                     |
| `publishedAt`  | string?                                           | microCMS標準公開日時               |
- **取得関数**: `fetchNewsListServer`（`info` エンドポイント、最大20件、`-publishedAt,-createdAt` 順）/ `fetchNewsDetailServer`（IDで1件取得）
- **キャッシュ**: `staleTime = 5分`（NEWS_STALE_TIME）
- **表示**: ヘッダーベル（`NewsBell` + Popover、未読バッジ付き）/ ユーザーメニュー / `/news` 一覧・`/news/$id` 詳細ページ（公開ルート）
- **未読管理**: localStorage の `poohma_last_read_news_time`（Unix ms）と最新記事の `published_at` を比較。ベル開封時に更新。

---

## 8. 監査ログ (`auditLogs`) エンティティ

`auditLogs` テーブルは、レコードの全操作（作成・更新・削除・ヒント閲覧・共有設定変更・管理者変更）を家族単位で時系列記録する書き込み専用テーブル。

### 記録トリガー・操作種別

| action                  | トリガー                               | familyId               | targetAccountId      |
| ----------------------- | -------------------------------------- | ---------------------- | -------------------- |
| `RECORD_CREATE`         | `createRecord`                         | ownerType=familyのとき | ownerType=userのとき |
| `RECORD_UPDATE`         | `updateRecord`                         | ownerType=familyのとき | ownerType=userのとき |
| `RECORD_DELETE`         | `deleteRecord` / `deleteRecords`       | ownerType=familyのとき | ownerType=userのとき |
| `HINT_VIEW`             | `logRecordHintView`                    | ownerType=familyのとき | ownerType=userのとき |
| `SHARE_SETTING_CHANGED` | `shareRecord` / `unshareRecord`        | 常にfamilyIdあり       | -                    |
| `ADMIN_CHANGED`         | `addRecordAdmin` / `removeRecordAdmin` | 常にfamilyIdあり       | -                    |

### データ保持・クリーンアップ

- **保持期間**: 3年（1095日、`RETENTION_MS = 3 * 365 * 24 * 60 * 60 * 1000`。閲覧ログ `viewLogs` は 180日保持）
- **定期削除**: 24時間間隔cron（`cleanupOldAuditLogsInternal`）が `by_createdAt` インデックスで期限切れログを100件ずつバッチ削除。件数上限到達時は `ctx.scheduler.runAfter(0, ...)` で再帰実行。
- **actorDisplayNameの保存**: 脱退・アカウント削除後もログ一覧で権限者を識別できるよう、操作時点の表示名を参照切れに顧慮して保存する。取得時（`getFamilyAuditLogs` / `getRecordAuditLogs`）には DB から最新の `displayName` を上書きして返す。

### UI連携とCSVエクスポート

- **レコード詳細画面** (`routes/(app)/records/$id.tsx`): `RecordAuditHistoryAccordion` コンポーネントが `getRecordAuditLogs`（最大30件）を購読し、アクセス・変更履歴をアコーディオンUIで表示。
- **家族画面** (`routes/(app)/family.tsx`): `FamilyAuditLogSection` コンポーネントが `getFamilyAuditLogs`（ページネーション）を購読し、家族のアクティビティログをアコーディオンUIで表示。
- **CSVエクスポート** (`exportFamilyAuditLogs`): 家族画面から「全期間」または「年単位（JST基準）」で監査ログを一括ダウンロード可能。CSVインジェクション対策（`sanitizeCsvValue`）とUTF-8 BOMを付与してクライアントで生成。
- **ヒント閲覧ログ記録**: `CredentialCard` コンポーネントの暗号復号成功時に `logRecordHintView` Mutationを非同期呼び出し（失敗してもUIに影響しない）。

---

## 9. 安定ID (`stableId`) と CSV 差分突合

PoohMa では、CSVエクスポート・インポートを単なるバックアップにとどまらず、手元での一括編集・差分更新ワークフローとして機能させるため、`stableId` を導入している。

### 9.1 `stableId` の役割と不変条件

- **環境非依存の安定識別子**: Convex の内部不透明ID（`_id`）と異なり、UUID v4 による永続的な識別子を `serviceRecords.stableId` および `credentials.stableId` に付与。
- **自動生成**: `createRecord`, `importRecords` による新規作成時に必ず `crypto.randomUUID()` で自動生成。
- **ワンショット・バックフィル**: 既存レコード・クレデンシャルには `migrations:backfillStableIds` によって一括付与（アプリ実行時の遅延パッチは行わない）。
- **インデックス**: `by_family_stableId`, `by_stableId`, `by_recordId_stableId` により高速な突合を実現。

### 9.2 CSV 差分インポートの判定ルール

- **CREATE**: `RecordId` が空または列なし。新規レコードとして登録（OGP・ふりがな自動補完、ヒント暗号化、`OwnerType` が空欄または列なしの場合はアカウントの `users.defaultOwnerType` を適用）。
- **UPDATE**: `RecordId` が一致し、DB上の値と差分がある場合。非空セルのみを更新。
- **SKIP**: 全項目一致、またはCSV側の全セルが空の場合。既存値を維持（空セルによる意図しないデータ削除を完全防止）。
- **ERROR**: 存在しない `RecordId`、CSV内での重複 `RecordId`、異なるレコードに属する `CredentialId`。
- **E2EE保護**: PasswordHint が空欄の場合は暗号化処理・パスコードアンロックをスキップし既存暗号ヒントを維持。平文入力時のみ再暗号化を実行。

---

## 10. デモファミリー環境のライフサイクルと定期リセット

ポートフォリオ閲覧者や試用ユーザー向けに、代表的なサービスレコード群があらかじめ投入された公開デモ環境を提供する。

### 10.1 デモファミリーの不変条件

- **コホート間データ隔離**: リセット境界を跨いだゲストコホート間で、互いの痕跡（レコード、操作履歴、閲覧ログ、参加申請、招待コード等）を一切閲覧できないこと。リセット処理は「環境を初期化する」のではなく「**コホート間の情報障壁を構築する**」と捉える。
- **手動承認制の維持**: 既存の招待・承認フロー（`createJoinRequest` → 管理者手動承認）をそのまま使用。プロダクションコードにデモ専用の条件分岐を持ち込まず、管理者の承認制による安全性を実演。
- **無期限招待コード**: `familyInvites` の `code === DEMO_INVITE_CODE` を 2099年（`FAR_FUTURE_MS`）まで有効に維持。
- **完全リポジトリレス実行**: GitHub Actions から `POST /resetDemoFamily`（`x-internal-secret` 定数時間比較認証）を `curl` で直接呼び出し。チェックアウトや Node/pnpm インストール不要で 1〜2 秒で完了。

### 10.2 リセット処理の整合性と順序

1. **対象特定**: `DEMO_FAMILY_ID` と `DEMO_ADMIN_USER_IDS` を環境変数照合。指定管理者以外のメンバーを「ゲスト」として特定。
2. **完全消去（ゲスト個人レコード＋共有レコード）**:
   - デモファミリーの共有レコード（`familyId === DEMO_FAMILY_ID`）を完全消去。
   - ゲストが作成した個人所有レコード（`ownerType === "user"`）もすべて一時データとして完全消去。
   - `pendingExportVaults` は退避せず、ゾンビデータを残さない。
3. **閲覧ログ・移行データのクリーンアップ（コホート間漏洩防止）**:
   - `viewLogs`（`familyId === DEMO_FAMILY_ID`）をファミリー単位で一括パージ。
   - ゲストの `familyMigrations`（`sourceFamilyId` or `targetFamilyId === DEMO_FAMILY_ID`）を全削除。
4. **ゲストkick**: ゲストの `familyId` を `undefined` にパッチ（メール送信はスキップ）。
5. **参加申請のクリーンアップ**:
   - `approved` / `rejected`: 判定済みなので無条件で全削除。`approved` 放置はキック後のロックインバグを引き起こすため必須。
   - `pending`: 直近の申請者保護のため、48 時間経過分のみ削除。
6. **監査ログの全パージ**: `auditLogs`（`familyId === DEMO_FAMILY_ID`）を全件パージ。パージ後にリセット完了ログ 1 件のみ新規記録（クールダウンガード判定に必要）。
7. **初期データ再投入**: `demoRecords.json`（E2Eシード由来の暗号化済み実データ）からレコード・クレデンシャルを一括再作成。
8. **招待コードのクリーンアップと維持**: デモ固定コード以外の追加招待を全削除し、デモ固定コードの有効期限を 2099 年に延長。
9. **実効的防御策**: 直近 10 分以内の連続実行はクールダウンガードによりスキップ。

---

## 11. メール通知設定 (`emailNotificationSettings`) と加入申請インジケーター

### 11.1 メール通知設定の用途別分離

ユーザーのノイズ低減とセキュリティ担保を両立するため、通知を「必須（MUST）」と「オプトアウト可能」に厳格分類。

- **オプトアウト不可（強制送信）**:
  - `recoveryOtp`（リカバリー認証コード）
  - `newDeviceLogin`（新端末ログイン検知）
  - `passcodeRotated`（マスターパスコード変更）
  - `recoveryKitIssued`（リカバリーキット発行）
  - `familyMigrationCompleted`（家族移行完了）
  - `memberKicked`（家族からのキック通告）
  - `accountDeleted`（アカウント完全削除）
- **オプトアウト可能（デフォルト: true）**:
  - `notifyRecordChanges`: レコードの家族共有設定変更・管理者追加/解除
  - `notifyFamilyActivity`: 家族への新規メンバー加入・参加申請受信
  - `notifyDataExport`: CSV一括エクスポート実行通知
  - `notifySecuritySettings`: 生体認証登録/解除通知
- **設定保存**: `users.emailNotificationSettings`（マイグレーション不要、未設定時は自然に true フォールバック）。

### 11.2 未処理加入申請インジケーター（点灯ライト & バッジ）

- **対象**: ファミリー管理者（`isFamilyAdmin`）かつ `joinRequests` のステータスが `pending` の場合。
- **UI表示**:
  - `AppHeader.tsx`: ユーザーアバターの右上にオレンジ色のアニメーション点灯ランプ（`animate-ping` ＋ 固定ドット）を表示。
  - `UserMenu.tsx`: モバイルシートおよびデスクトップメニュー内の「家族管理」項目横に未処理件数バッジ（例: `1件の申請` / `1`）を表示。

---

## 12. レコード所有権モデル (`ownerType`) と後方互換性方針

- **所有権の厳格な二分法**:
  - `ownerType === "user"`: 個人所有レコード。作成者のアカウントにのみ紐づき、家族所属後も非公開。
  - `ownerType === "family"`: 家族共有レコード。家族内の全員が閲覧可能であり、個別管理者（admins）またはファミリー管理者が管理。
- **アカウント単位のデフォルト共有設定 (`users.defaultOwnerType`)**:
  - 各 PoohMa アカウント（`users`）は新規登録時の初期所有設定 `defaultOwnerType: "user" | "family"` を保持する（`syncUser` / `createAccount` による作成時初期値は `"user"`）。
  - Web 新規登録画面（`/records/new`・拡張機能追加導線）および CSV インポートの新規追加行（`OwnerType` 空欄または列省略時）に適用され、登録画面での個別変更や明示的 CSV 指定・既存更新行の維持（空欄時不変）を妨げない。
- **全レコード設定済み前提（後方互換フォールバックの排除）**:
  - 本番・検証環境ともにすべてのレコードに対して `ownerType`（`"user"` または `"family"`）がマイグレーションおよび初期設定済みであり、未設定（`undefined`）レコードは存在しない。
  - アプリケーションコード側で `getEffectiveOwnerType` などの未設定フォールバックを過剰に追加・維持することは、コードの認知的複雑性を増やし KISS 原則に反するため行わない。バックエンドおよびクライアントの所有権判定は `record.ownerType === "user"` の直接比較で一貫させる。

---

## 13. スキーマ必須化と整合性保証（バックフィル完了と後方互換性排除）

PoohMa では、過去の機能拡張に伴い暫定的に `v.optional()` とされていたフィールドについて、ワンショットマイグレーション（[`.ai/workflows/one-shot-migration.md`](./workflows/one-shot-migration.md)）による全件バックフィル完了後に完全必須化（Non-nullable化）を実施している。

### 13.1 必須化されたフィールド一覧

| テーブル              | 必須化されたフィールド                                                                 | 整合性保証と初期値ルール                                                                                                                                                |
| :-------------------- | :------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `families`            | `masterKeyEncrypted`, `masterKeyIv`, `masterKeySalt`, `kdfIterations`, `cryptoVersion` | 家族作成時に暗号資材・KDFメタデータをアトミックに初期化。レガシー家族はバックフィル完了済み。                                                                           |
| `users`               | `createdAt`, `defaultOwnerType`                                                        | アカウント作成（`createAccount` / `syncUser`）時に `createdAt: Date.now()` および `defaultOwnerType: "user"` で初期化。既存ユーザーは `"user"` でバックフィル完了済み。 |
| `serviceRecords`      | `familyId`, `sortKey`, `ownerType`, `admins`, `revision`, `updatedByAccountId`         | レコード作成・インポート時に必須。共有設定変更・資格情報変更等の全 mutation で `updatedAt`, `revision`, `updatedByAccountId` がアトミックに同期更新される。             |
| `pendingExportVaults` | `kdfIterations`, `cryptoVersion`                                                       | 被キック時の Vault 生成時に旧家族の KDF メタデータを完全退避。                                                                                                          |
| `credentials`         | `stableId`                                                                             | レコード内クレデンシャルの安定識別子として作成時に UUID v4 を自動採番。                                                                                                 |

### 13.2 整合性保証の原則

1. **アプリ側フォールバックの排除**: スキーマで必須化されたフィールドに対して、ビジネスロジック内で `field ?? fallback` や `if (!field)` のような不要な防御コードを記述しない（KISS 原則）。
2. **監査ログ・更新者追跡の同期**: `serviceRecords` を変更する全 mutation（`shareRecord`, `unshareRecord`, `addRecordAdmin`, `removeRecordAdmin`, `createCredential`, `updateCredential`, `deleteCredential`, `reorderCredentials` 等）において、`updatedAt` のみならず `revision: record.revision + 1` および `updatedByAccountId: ctx.user._id` を漏れなく同期更新する。

---

## 14. 拡張機能連携（短命同期コード `extensionSyncCodes`）のライフサイクル

```mermaid
flowchart TD
    Ext["拡張機能 Side Panel<br/>ログインボタン押下"] -->|"nonce (UUID) 生成 & 保存<br/>/auth/extension-sync?nonce=... を新規タブ起動"| Web["PoohMa Web<br/>同期画面 (/auth/extension-sync)"]
    Web -->|"1. nonce ガード検証<br/>2. 未認証時 /login リダイレクト<br/>3. issueSyncToken(nonce, customToken)"| ConvexIssue["Convex DB (extensionSyncCodes)<br/>短命同期コード発行 (UUID, TTL 30s)<br/>+ customToken を一時格納"]
    Web -->|"window.postMessage<br/>(nonce, code, theme)<br/>※トークン完全排除 (Zero Token Exposure)"| ContentScript["拡張機能 Content Script<br/>(同一オリジン検証 & 受信)"]
    ContentScript -->|"chrome.runtime.sendMessage<br/>(AUTH_SYNC_TOKEN: nonce, code)"| Background["拡張機能 Background (Service Worker)"]
    Background -->|"redeemSyncToken(nonce, code)"| ConvexRedeem["Convex DB<br/>即時物理削除 (Single-Use)<br/>& ユーザー・家族・customToken 返却"]
    Background -->|"Background REST API (exchangeCustomToken)<br/>idToken / refreshToken 取得"| Storage["chrome.storage.local (TRUSTED_CONTEXTS)<br/>セッション保存 & 即時有効化"]
    Storage --> Ready["連携完了・利用可能"]
```

- **Zero Token Exposure（DOM・Content Script からのトークン完全排除）**: `window.postMessage` や Content Script には `idToken` や `customToken` などの認証トークンを一切乗せず、Convex のバックチャネル（`extensionSyncCodes`）経由で Background が直接引き取る。
- **短命 TTL（30秒）**: 不正傍受や放置による悪用を防ぐため、発行から30秒で自動失効（Crons による定期パージ対象）。
- **Single-Use（使い捨て・即時物理削除）**: `redeemSyncToken` で検証成功した瞬間にレコードを物理削除し、リプレイ攻撃や横取りを完全排除。
- **nonce バインディング**: 拡張機能が生成した `nonce` と同期コードをペアで検証することで、第三者画面からの不正な連携リクエストを遮断。
- **Custom Token の即時破棄と長期セッション維持**: Background で `customToken` を Firebase Auth REST API で引き換えた後、`customToken` は一切ストレージに保存せず即座に破棄する。Web 側と同じく `refreshToken` のみを Single Source of Truth として `chrome.storage.local` に保持し、ID トークン失効時は `refreshToken` を用いて自動更新することで長期セッションを維持する。
- **家族暗号メタデータのバックグラウンド自動同期 (`SYNC_SESSION_STATE`)**: 家族のパスコード変更や暗号メタデータ更新が発生した場合、拡張機能側で古い暗号メタデータを保持したままだとアンロックに失敗し続ける。そのため、拡張機能はアンロック時・状態リフレッシュ時・レコード取得時に `SYNC_SESSION_STATE` メッセージ（`SyncSessionStateMessageSchema`）経由で Convex `extensionAuth.getSessionState` を呼び出し、最新の `family` 暗号メタデータをバックグラウンドで自動同期する。ストレージ上の暗号メタデータ更新（`changes.family`）を検知した場合は直ちにインメモリ鍵を破棄して再ロックし、安全な再アンロックを促す。
- **ドメイン照合とログインID安全入力補助 (`CONTENT_FILL_LOGIN_ID`)**: 候補抽出（`rankRecordUrl` / `sortByDomainRank`）およびログインID入力補助検証（`matchRecordUrl` / `isEligibleForIdFill`、`FillLoginIdMessageSchema` の `recordUrl` による Content Script 側再検証）は、`isCompatibleProtocol`（同一スキームおよび保存 `http:` → 閲覧 `https:` のセキュア昇格のみ許可、逆のダウングレードは遮断）と `tldts`（`allowPrivateDomains: true`）による同一登録可能ドメイン（eTLD+1）境界を Single Source of Truth として共有する。先頭 `www.` の有無を吸収した正規化ホスト一致（`"exact"`）および同一 eTLD+1 内の関連サブドメイン一致（`"related"`、ポート一致必須）を許可し、別ドメイン・PSL Private Domain 越境・ポート不一致・HTTPS 降格は `"none"` として遮断する。

---

## 15. バックエンド・インデックス構成とクエリ最適化

Convex バックエンドにおける全件スキャン（`.collect()`）の肥大化を防止し、データ量増加時もクエリパフォーマンスと無料枠消費を抑えるため、以下のインデックス構成とクエリ方針を徹底する。

### 15.1 主要インデックス一覧と用途

| テーブル         | インデックス名            | インデックス構成フィールド    | 主な用途・最適化対象                                                                            |
| :--------------- | :------------------------ | :---------------------------- | :---------------------------------------------------------------------------------------------- |
| `users`          | `by_createdAt`            | `["createdAt"]`               | 管理画面ダッシュボード等における直近新規登録ユーザー集計（全件スキャン排除）                    |
| `contacts`       | `by_status`               | `["status"]`                  | お問い合わせ管理画面におけるステータス別（UNREAD/READ/RESOLVED）高速集計                        |
| `serviceRecords` | `by_accountId_isArchived` | `["accountId", "isArchived"]` | 家族未所属アカウントのレコード取得時におけるアーカイブ状態別（active/archived）インデックス抽出 |

### 15.2 インデックス優先原則

1. **メモリ内 `.filter()` による全件読み出しの禁止**:
   - `archiveStatus` や `status` など定数的なカテゴリや状態フラグによる絞り込みを行う際、テーブル全件を `.collect()` してから JavaScript の `.filter()` で絞り込んではならない。必ず対応する適切なインデックス（`withIndex`）を用いて DB 段階で必要件数のみを走査すること。
2. **家族未所属ユーザーのクエリ最適化**:
   - `serviceRecords` において家族所属アカウントは `by_family_isArchived` 等で効率的に走査されるが、家族未所属アカウントの個人レコードも `by_accountId_isArchived` インデックスを活用することで全件スキャンを回避する。
