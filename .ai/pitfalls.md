# PoohMa Pitfalls & Gotchas Index

作業対象ドメインのファイルのみをピンポイントで参照すること（トークン効率最大化）。

## 1. ドメイン別 Pitfalls 一覧

| ドメイン                        | ファイル                                                                     | 主な内容                                                                                                             |
| :------------------------------ | :--------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| **PR レビュー & ガードレール**  | [`.ai/pitfalls/review-and-guardrails.md`](pitfalls/review-and-guardrails.md) | 外部AI審査・却下基準、SSoT/KISS、Doc-Sync、見送り要件、前例主義、共通パッケージエイリアス                            |
| **バックエンド & Convex**       | [`.ai/pitfalls/backend-convex.md`](pitfalls/backend-convex.md)               | `convex dev --once`、RLS、Proxyキャッシュ衝突、ID混同、定数時間比較、DB I/O・`.collect()`禁止、監査ログ削除境界      |
| **認証 & セッション**           | [`.ai/pitfalls/auth-session.md`](pitfalls/auth-session.md)                   | Firebase Auth SSoT、Cookie依存、ログアウト競合、リカバリー失効、`useConvexAuth`、`firebase-admin` v14                |
| **暗号化 (E2EE) & WebAuthn**    | [`.ai/pitfalls/crypto-e2ee.md`](pitfalls/crypto-e2ee.md)                     | WebAuthn PRF、CryptoKey `extractable`、`KDF_VERSIONS`、復号失敗フォールバック禁止、オフラインキャッシュ禁止          |
| **フロントエンド・React・UI**   | [`.ai/pitfalls/frontend-react.md`](pitfalls/frontend-react.md)               | `useEffect`依存、OGP競合、二重送信、`as unknown as`禁止、Driver.js、iOS/PWAスクロール、`@dnd-kit`、Zod coerce、jsdom |
| **Chrome 拡張機能**             | [`.ai/pitfalls/extension.md`](pitfalls/extension.md)                         | SWリスナーネスト禁止、in-flight分離、暗号世代分離、`sender.url`、フォーム解析、URL照合・PSL、デザイン同期            |
| **E2E テスト & ルーティング**   | [`.ai/pitfalls/e2e-testing.md`](pitfalls/e2e-testing.md)                     | プロダクション改変禁止、CORS拒否、並列UID分離、ローカルConvex Docker、peerDependencies分裂                           |
| **CI/CD & GitHub Actions**      | [`.ai/pitfalls/workflow-ci.md`](pitfalls/workflow-ci.md)                     | `jq --arg`、SC2086、タイムアウト、Scoped Env、`actions.lock`、Playwrightコンテナ、`pnpm/setup`、`check:cms`          |
| **実行環境 & PowerShell**       | [`.ai/pitfalls/environment-shell.md`](pitfalls/environment-shell.md)         | `()` / `$` クォート、`@' ... '@` UTF-8 一時ファイル、CWE-295、WXTフラット構成、pnpm v12 `.exe`                       |
| **設定・外部API・ドキュメント** | [`.ai/pitfalls/config-and-docs.md`](pitfalls/config-and-docs.md)             | Biome Markdown非対応、CI環境変数、CSP、Google Picker、`file:///`禁止、読者別文体                                     |

## 2. キーワード逆引き索引

- **CodeRabbit / 外部AI / 二重化**: [`.ai/pitfalls/review-and-guardrails.md`](pitfalls/review-and-guardrails.md)
- **toast.error / 生エラー / CWE-209**: [`.ai/invariants.md`](invariants.md) 第5節
- **convex dev --once / DB I/O / 移行突合**: [`.ai/pitfalls/backend-convex.md`](pitfalls/backend-convex.md)
- **Session Cookie / ログアウト / firebase-admin**: [`.ai/pitfalls/auth-session.md`](pitfalls/auth-session.md)
- **useEffect / @dnd-kit / Driver.js / iOS / Zod**: [`.ai/pitfalls/frontend-react.md`](pitfalls/frontend-react.md)
- **WXT / SidePanel / フォーム解析 / URL照合**: [`.ai/pitfalls/extension.md`](pitfalls/extension.md)
- **Playwright / Vitest / ローカルDocker**: [`.ai/pitfalls/e2e-testing.md`](pitfalls/e2e-testing.md)
- **actionlint / actions.lock / check:cms / Scoped Env**: [`.ai/pitfalls/workflow-ci.md`](pitfalls/workflow-ci.md)
- **PowerShell / 文字化け / PR・コミット**: [`.ai/pitfalls/environment-shell.md`](pitfalls/environment-shell.md)、[`.agents/skills/pr-and-git-workflow/SKILL.md`](../.agents/skills/pr-and-git-workflow/SKILL.md)
- **CSP / Google Picker / `file:///`**: [`.ai/pitfalls/config-and-docs.md`](pitfalls/config-and-docs.md)
