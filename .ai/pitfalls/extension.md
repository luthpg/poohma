# Pitfalls: Chrome 拡張機能 (`apps/extension`)

Chrome 拡張機能（Manifest V3, WXT, React 19, Side Panel / Popup / Background / Content Script）の落とし穴と回避法。

### WebExtension Service Worker でのリスナーネスト登録禁止

- **NG**: `chrome.runtime.onMessage.addListener` 内部で `chrome.storage.onChanged.addListener` 等を登録し、未登録や多重登録リークを起こす。
- **OK**: グローバルなイベントリスナーは必ず `defineBackground(() => { ... })` トップレベルで 1 回だけ宣言的に登録する。
- **参照**: `apps/extension/entrypoints/background.ts`

### マルチアカウント境界と in-flight Promise のアカウント分離

- **NG**: 単一の `let inflightPromise = null` で取得リクエストを重複排除し、アカウント切替時に他アカウントの Promise を再利用してクロステナント漏洩を起こす。
- **OK**: `Map<string, Promise<...>>` で `accountId` 単位に分離管理し、完了・アカウント切替・ログアウト時に確実にクリアする。
- **参照**: `apps/extension/entrypoints/background.ts`

### クライアント暗号処理とデータフェッチの世代管理分離

- **NG**: アカウント切替用の単一世代（`accountGenerationRef`）をロック時にも使い回し、ロック時の進行中 `refreshState` が破棄されて白画面になる（またはロック前復号の平文が復活する）。
- **OK**: データ取得用 `accountGenerationRef` と暗号処理専用 `cryptoGenerationRef` を分離し、ロック時は暗号世代のみ進めて復号完了時に突合する。
- **参照**: `apps/extension/entrypoints/sidepanel/App.tsx`

### 複数パネル・ウィンドウでのアカウント切替時の旧一覧即時破棄

- **NG**: `storageListener` で外部切替を検知した際に鍵だけ消して `records` を残し、新アカウント取得遅延・失敗時に旧アカウントのサービス名・ID が画面残留する。
- **OK**: 自パネル切替・外部通知いずれでも即座に同期的に `setRecords([])` を実行して旧テナント情報を完全クリアする（同一アカウント通常リフレッシュ失敗時のみ既存一覧を維持）。
- **参照**: `apps/extension/entrypoints/sidepanel/App.tsx`

### 認証同期のリトライタイマー・リスナー二重発火とゾンビ状態

- **NG**: 再試行時に旧タイマー/リスナーを解除せず古いタイムアウトで成功状態を上書きする、ストレージ読取の世代確認を省く、連携タブ閉鎖時のタイムアウト/キャンセル手段がない。
- **OK**: (1) `attemptCleanupRef` で再試行・アンマウント時にタイマー/リスナーを一括解除、(2) `refreshState` で `accountGenerationRef` を読取前後で突合、(3) 60秒自律タイムアウト＋手動キャンセルで `pendingSyncNonce` を消去する。
- **参照**: `apps/web/src/routes/(public)/auth.extension-sync.tsx`, `apps/extension/entrypoints/sidepanel/App.tsx`, `apps/extension/lib/auth.ts`

### Background 送信元検証での `sender.tab?.url` 欠落

- **NG**: `sender.tab?.url` のみを参照し、ナビゲーション途中や権限スコープで `undefined` になって正規通信を拒否する。
- **OK**: `const senderUrl = sender.tab?.url || sender.url;` とフォールバックし、両方欠落時のみ拒否。取得後に `isTrustedPoohmaOrigin` と期待パスを検証する。
- **参照**: `apps/extension/entrypoints/background.ts`, `apps/extension/lib/url.ts`

### フォーム解析の `hidden`/`checkbox` 誤検知と自アプリ除外

- **NG**: 単純な `input[name*="login" i]` で `<input type="hidden" value="1">` を誤抽出し、また PoohMa 自身のパスコード欄に保存サジェストを出す。
- **OK**: `type` ホワイトリスト（`text`, `email`, `tel`, `url`）をハードゲートとし多層スコアリングで抽出。`isTrustedPoohmaOrigin(window.location.origin)` ではサジェストを完全無効化する。
- **参照**: `apps/extension/lib/form-detection.ts`, `apps/extension/entrypoints/content.ts`, `apps/extension/tests/form-detection.spec.ts`

### URL 照合の非対称スキーム安全性と PSL 境界内 ID 入力

- **NG**: `exact` のみ許可して `www.` や同一 eTLD+1 サブドメインで入力拒否する、または `https:` 登録を `http:` サイトへ許可（SSL Stripping 漏洩）、あるいは eTLD+1 外の曖昧一致を許す。
- **OK**: `isCompatibleProtocol` で同一スキームおよび **保存 `http:` → 閲覧 `https:` 昇格のみ許可**（逆は厳格遮断）。`www.` 吸収の `exact` と `tldts`（`allowPrivateDomains: true`）による同一 eTLD+1 `related` を入力許可し、`none` はボタン `disabled`、Tier 2/3 は「関連ドメイン」バッジを明示する。なお 1 レコード複数 URL 化は DB・UI・CSV・下書き全体への波及とパスワード使い回し助長懸念があるため見送り、同一ドメイン系サブドメイン課題は本 PSL 照合で解く（KISS 原則）。
- **参照**: `packages/shared/src/utils/url-matcher.ts`, `apps/extension/tests/url-matching.spec.ts`

### Web アプリとのデザインシステム・安全機構の調和

- **OK**: `--radius: 6px`、`.shadow-border`、Web 同一 OKLCH ダークパレット、OS テーマ自動追従、5分無操作オートロック（手動ロックボタン撤廃）、公式アイコンアセットを Web と統一する。
- **参照**: `apps/extension/styles/globals.css`, `apps/extension/lib/useTheme.ts`, `apps/extension/lib/useInactivityLock.ts`, `.docs/DESIGN.md`
