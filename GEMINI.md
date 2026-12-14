# Project Rules & System Instructions

## 0. Core Guardrails（絶対不変原則）

- **`main` 直接コミット・プッシュ禁止**: 必ず `origin/main` からトピックブランチを切り、PR 経由でマージする。
- **提案と合意の分離（先走り実装禁止）**:
  - 非破壊的指示（「チェックして」「調査して」「どう思う？」等）、方針変更（`replan` / `deny`、または計画外の設計課題・副作用の発見時）、外部レビュー（CodeRabbit 等）指摘対応時は、**分析・修正方針案の提示のみでツール呼び出しを停止してターンを終了**し、ユーザーの明示承認後に着手する。
  - 外部 AI 指摘は盲従せず、[`.ai/invariants.md`](./.ai/invariants.md) と KISS 原則に照らして却下すべきものは根拠を示して却下する。
- **テスト失敗時のプロダクションコード（DOM構造・`data-testid` 付与等を含む）独断改変禁止**: まずテスト側を疑い、プロダクション修正が必要な場合は事前に事象・原因・修正案を報告して合意を得る。
- **フロントエンド生エラー・生ログ露出禁止（CWE-209 / 暗号鍵保護）**: `toast.error(error.message)` やブラウザ側 `console.*(error)` での生例外出力を厳禁とし、固定の日本語メッセージのみ表示する（[`.ai/invariants.md`](./.ai/invariants.md) 第5節）。
- **Single Source of Truth & KISS（二重化・過剰防衛禁止）**: 「念のため両方に保存・二重チェック」「未移行データ検査ガードのアプリ混入」を禁止し、単一の責任所在に一本化する。
- **`.env` 等の閲覧・編集禁止**: `.env` / `.env.*` / ローカル設定ファイルはツールで閲覧・編集しない。
- **Artifacts 履歴保持**: Implementation Plan 等の更新時は過去内容や制約条件を消去せず、アーカイブまたは追記で保持する。
- **コミット前ゲート**:
  - 結合動作に影響する変更（UI / 認証 / E2EE / Convex / CSV 等）: `pnpm test:e2e:local`（または `pnpm test:e2e`）合格必須。Convex 変更時は事前に `pnpm convex:dev:once`。
  - `.github/workflows/*.yml` 変更時: `pnpm lint:workflows`（Docker 起動必須）でエラー 0 件確認。
  - 全変更共通: `pnpm check:doc-sync`（[`.ai/workflows/doc-sync.md`](./.ai/workflows/doc-sync.md)）と `pnpm check:knowledge` を実行し、仕様・知見を同期する。

## 1. Environment & Verification Commands

- **OS / Shell**: Windows PowerShell 7（`&&` 対応）。パッケージマネージャは `pnpm` のみ（`npm` / `yarn` 禁止）。
- **PowerShell 必須注意点**: `()` や `$` を含むパスはシングルクォート囲み（例: `'apps/web/src/routes/(app)/records/$id.tsx'`）。コミット・PR・コメント本文は **`@' ... '@`（シングルクォートヒアドキュメント）＋ BOM なし UTF-8 一時ファイル** 経由（`@"` 厳禁）。
- **主要コマンド**:
  - `pnpm verify`: `typecheck` → `check`（Biome）→ `test` → `build` 一括実行
  - `pnpm test:e2e:local` / `pnpm test:e2e`: ローカル Docker Convex / クラウド Preview での E2E
  - `pnpm convex:dev:once`: 開発環境へのワンショット反映＋型生成（常駐 `convex dev` 禁止）
  - `pnpm lint:workflows`: actionlint + shellcheck
  - `pnpm check:doc-sync` / `pnpm check:knowledge`: ドキュメント同期判定 / ナレッジ参照切れ検証

## 2. Monorepo Structure

```text
poohma/
├── apps/
│   ├── web/              # @poohma/web (TanStack Start, React 19, E2E)
│   ├── admin/            # @poohma/admin (管理者コンソール: TanStack Start + Cloudflare)
│   └── extension/        # @poohma/extension (Chrome 拡張 MV3: WXT + React 19)
├── packages/
│   ├── backend/          # @poohma/backend (Convex schema, functions, RLS, 結合テスト)
│   ├── crypto/           # @poohma/crypto (E2EE 暗号・KDF コア)
│   ├── shared/           # @poohma/shared (Zod schemas, microCMS型, URL検証, React Email)
│   └── knowledge-tools/  # @poohma/knowledge-tools (参照切れ・Doc-Sync 検証)
├── workers/backup/       # @poohma/backup (Cloudflare Workers + R2 定期バックアップ)
├── .ai/                  # AI 向け圧縮ナレッジベース（オンデマンド参照）
├── .docs/                # 人間向け正規仕様・ADR・脅威モデル（必要箇所のみ部分参照）
└── .agents/skills/       # 定型作業向け専門スキル
```

## 3. Context Selection & Skills（オンデマンド読み込み）

- **タスク着手時**: 必ず [`.ai/workflows/context-selection.md`](./.ai/workflows/context-selection.md) でタスク種別に対応する **最小限の `.ai/` ファイルのみ** を事前参照し、種別と参照先を宣言する（`.docs/` は全文読まず必要セクションのみ部分参照）。
- **知見還元（Human-in-the-Loop）**: 普遍的知見を得たら勝手に書き込まず、[`.ai/workflows/knowledge-feedback.md`](./.ai/workflows/knowledge-feedback.md) に従い草案を提示して合意後に `.ai/pitfalls/` へ追記する。
- **専門スキル（`.agents/skills/`）**:
  - **PR・Git 操作・レビュー対応コメント**: [`.agents/skills/pr-and-git-workflow/SKILL.md`](./.agents/skills/pr-and-git-workflow/SKILL.md)
  - **モノレポ依存関係更新**: [`.agents/skills/monorepo-deps-update/SKILL.md`](./.agents/skills/monorepo-deps-update/SKILL.md)

## 4. `GEMINI.md` 編集指針（トークン効率・SSoT 維持ルール）

AI エージェントが本ファイルを編集・提案する際は、以下を厳守すること：

1. **行数上限（目安 100 行以内）**: 本ファイルは常時コンテキストにロードされるため、肥大化を防ぐ。
2. **記載範囲の限定**: 全タスク共通の「絶対禁止事項」「主要コマンド」「構成サマリー」「ルーティング起点」のみを記載する。
3. **二重記載・詳細埋め込みの禁止（SSoT）**:
   - ドメイン固有ルール・障害事例・長い手順書・マトリクス表は本ファイルに直書きせず、`.ai/` または `.agents/skills/` に配置して **1 行リンクのみ** 置く。
   - `.ai/invariants.md` や `.ai/workflows/context-selection.md` の記述を複製しない。
4. **追加時の圧縮原則**: 新規ルールを追加する前に、既存項目の統合・簡潔化または `.ai/` への切り出しを検討する。編集後は `pnpm check:knowledge` でリンク整合性を検証する。
