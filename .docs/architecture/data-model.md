# Data Model

## 概要

`packages/backend/convex/schema.ts` に定義された Convex スキーマをもとに、主要エンティティとリレーションを整理したものである。Convex はスキーマレスに近い柔軟な構造を許容するが、本書は現行の `schema.ts` の定義に忠実に記載する。

## ER Diagram

```mermaid
erDiagram
    FAMILIES ||--o{ USERS : "has members"
    FAMILIES ||--o{ SERVICE_RECORDS : "owns (family-shared)"
    FAMILIES ||--o{ FAMILY_INVITES : "issues"
    FAMILIES ||--o{ JOIN_REQUESTS : "receives"
    FAMILIES ||--o{ FAMILY_MIGRATIONS : "is source/target of"
    FAMILIES ||--o{ RECOVERY_OTPS : "scopes"
    FAMILIES ||--o{ RECOVERY_SESSIONS : "scopes"
    USERS ||--o{ SERVICE_RECORDS : "owns (personal)"
    USERS ||--o{ LOGIN_EVENTS : "logs in from"
    USERS ||--o{ JOIN_REQUESTS : "submits"
    USERS ||--o{ FAMILY_MIGRATIONS : "initiates"
    USERS ||--o{ RECOVERY_OTPS : "requests"
    USERS ||--o{ FAMILIES : "issues recovery kit for"
    SERVICE_RECORDS ||--o{ CREDENTIALS : "has"
    FAMILY_INVITES ||--o{ JOIN_REQUESTS : "is referenced by"

    FAMILIES {
        string name
        string masterKeyEncrypted
        string masterKeyIv
        string masterKeySalt
        number kdfIterations
        number cryptoVersion
        string recoveryMasterKeyEncrypted
        string recoveryMasterKeyIv
        string recoveryMasterKeySalt
        string recoveryCodeHash
        number recoveryKdfIterations
        number recoveryCryptoVersion
        number recoveryIssuedAt
        id recoveryIssuedByAccountId
        number updatedAt
    }
    USERS {
        string userId
        string email
        string displayName
        string photoURL
        id familyId
        string familyRole
        number onboardingVersion
        string defaultOwnerType
        number createdAt
        number updatedAt
    }
    SERVICE_RECORDS {
        string title
        string titleReading
        string url
        string ogpImage
        string ogpDescription
        string memo
        string userId
        id accountId
        id familyId
        string ownerType
        id ownerFamilyId
        array admins
        array tags
        boolean isSample
        number updatedAt
    }
    CREDENTIALS {
        id recordId
        string label
        string loginId
        string passwordHint
        string passwordHintIv
        string passwordHintDekEncrypted
        string passwordHintDekIv
        number order
        number updatedAt
    }
    FAMILY_INVITES {
        id familyId
        string code
        string createdBy
        number createdAt
        number expiresAt
        number revokedAt
        number useCount
    }
    JOIN_REQUESTS {
        id familyId
        string userId
        id accountId
        id invitedByCode
        string status
        number createdAt
        number updatedAt
    }
    FAMILY_MIGRATIONS {
        string userId
        id accountId
        id sourceFamilyId
        id targetFamilyId
        array serviceRecordIds
        string status
        number createdAt
        number expiresAt
    }
    RECOVERY_OTPS {
        id accountId
        id familyId
        string codeHash
        number expiresAt
        number attempts
        number lastSentAt
    }
    RECOVERY_SESSIONS {
        id accountId
        id familyId
        string sessionTokenHash
        number expiresAt
    }
    LOGIN_EVENTS {
        id accountId
        string userId
        string deviceId
        string deviceName
        string ipAddress
        string location
        boolean isNewDevice
        number loginAt
    }
```

## エンティティ補足

### FAMILIES

- 家族グループ単位のレコードで、E2EEの鍵材料（マスターキー・リカバリーマスターキーの暗号化済み値、ソルト、反復回数、暗号化スキームバージョン）を保持する。
- `kdfIterations` / `cryptoVersion` をレコード単位で保持することで、将来 PBKDF2 の反復回数を引き上げた場合でも、旧パラメータで作成された既存データを後方互換的に復号できる（Issue #140）。
- `recoveryIssuedAt` / `recoveryIssuedByAccountId` は、リカバリーキットを最後に発行したメンバーと日時を記録する。家族設定画面で「誰がいつリカバリーキットを発行したか」を他メンバーに表示するために用いられる。

### USERS

- PoohMa 内の個別アカウント（PoohMa Account）を表すエンティティ。
- 1つの Firebase 認証（同一の `userId: Firebase UID`）に対して、用途や所属家族ごとに複数の `users` レコードを作成可能（1:N）。
- 各 `users` レコード（Account）が独立した主キー（`_id: Id<"users">`）、表示名（`displayName`）、所属家族ID（`familyId`）、家族内ロール（`familyRole`: `"admin"` | `"viewer"`）、オンボーディング進捗（`onboardingVersion`）、および新規レコード作成・CSV新規追加（`OwnerType` 未指定）時のデフォルト共有設定（`defaultOwnerType`: `"user"` | `"family"`、作成時初期値 `"user"`）を保持する。
- 1つの Account が同時に所属できる家族グループは1つ（`familyId` は単一値）であり、別家族に所属したい場合は新規 PoohMa Account を作成して切り替える運用モデルを採用している。

### SERVICE_RECORDS

- クレデンシャル管理の中心となるエンティティ。`ownerType`（`"user"` | `"family"`）により個人所有か家族共有かを切り替え、`ownerFamilyId` と `admins` は共有時のみ意味を持つ（Drive型ACLモデル、Issue #137）。
- `titleReading` はサービス名のふりがな（自動取得または手動編集）で、ダッシュボードの五十音順ソートに利用される（Issue #118「nameソートに読み仮名が使われていない」の修正で追加）。`ogpImage` / `ogpDescription` は登録時に自動取得したOGPメタデータのキャッシュで、いずれも平文で保存される（暗号化対象外のメタデータ）。
- インデックス：`by_userId`, `by_accountId`, `by_family_sortKey`（家族内の並び順取得）, `by_family_isSample`, `by_ownerType_accountId`, `by_ownerType_ownerFamilyId`（フルテーブルスキャンを避けた効率的な取得に利用）。

### CREDENTIALS

- 各サービスレコードに紐づく認証情報（ログインID、パスワードヒント等）を管理する独立テーブル（Issue #139）。
- `recordId` によるインデックス（`by_recordId`）を持ち、`order` によって表示順序を制御する。
- パスワードヒント等の暗号化データ（`passwordHint` / `passwordHintIv` / `passwordHintDekEncrypted` / `passwordHintDekIv`）を保持する。
- 1レコードあたり最大10件（`MAX_CREDENTIALS_PER_RECORD`）。親レコード削除時やアカウント削除時はカスケード削除される。

### FAMILY_INVITES / JOIN_REQUESTS

- 招待コード（`familyInvites`）と参加申請（`joinRequests`）は明確に分離されたテーブルであり、招待コード自体は「参加申請を送る権利」のみを表す（Issue #132）。実際の参加確定には `joinRequests.status` が `approved` になった上での別操作が必要。

### FAMILY_MIGRATIONS

- 家族グループの乗り換え（同一ユーザーが別の家族グループへ移る操作）を、準備（PREPARED）→確定（COMPLETED）／中断（ABORTED）／失効（EXPIRED）の状態遷移で管理する。
- `serviceRecordIds` に移行対象レコードのスナップショットを保持し、チャンク単位の再暗号化処理と楽観的ロック検証（Issue #174, #190）に用いる。

### RECOVERY_OTPS / RECOVERY_SESSIONS

- リカバリー時の2要素目（Email OTP）とその検証後に発行される短命な認可セッションを、それぞれ別テーブルとして分離している（Issue #134）。OTPコード・セッショントークンはいずれも平文ではなくハッシュのみ保存する。

### LOGIN_EVENTS

- ログイン通知・新規端末検知のための監査ログ。`isNewDevice` により初回端末からのログインを判定する。

## 関連ドキュメント

- [Architecture Overview](../architecture.md)
- [E2EE Design](../security/e2ee.md)
- [Threat Model](../security/threat-model.md)
- [Security Model](../security/security-model.md)
