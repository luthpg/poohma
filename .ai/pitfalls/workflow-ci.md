# Pitfalls: CI/CD & GitHub Actions ワークフロー

GitHub Actions ワークフロー作成・保守における落とし穴と対策（コミット前に必ず `pnpm lint:workflows` でエラー 0 件を確認）。

### 1. `jq` 内でのシェル変数直接参照

- **NG**: `jq -r '.key // $ACTOR'`（シングルクォート内で展開されず `jq` 未定義変数エラーで即死）。
- **OK**: `jq -r --arg actor "$ACTOR" '.key // $actor'`（`--arg` / `--argjson` 経由）。

### 2. `$GITHUB_OUTPUT` / `$GITHUB_STEP_SUMMARY` のクォート不足と個別リダイレクト

- **NG**: `>> $GITHUB_OUTPUT`（SC2086）や同一ファイルへの複数個別 `>>`（SC2129）。
- **OK**: `{ echo ...; echo ...; } >> "$GITHUB_OUTPUT"` とダブルクォート＋ブロックまとめ。

### 3. `curl` タイムアウト未指定・`curl | bash` 禁止

- **NG**: タイムアウトなし `curl`（最長6時間ハング）、`bash <(curl ...)`（CWE-829）。
- **OK**: `--connect-timeout 5..10 --max-time 15..60` を必須付与。ツール導入はバージョン固定の公式 Action または CI 同一イメージ（`ghcr.io/reviewdog/action-actionlint:v1.77.0`）を使用。

### 4. `actions/checkout` の shallow clone（`fetch-depth: 1`）と Template Injection

- **NG**: `fetch-depth: 1` で `git diff origin/main...HEAD` が失敗。`run:` 内に `${{ github.* }}` を直接展開（CWE-78 / zizmor 指摘）。
- **OK**: PR 差分検証時は `fetch-depth: 0`。全コンテキスト値はステップ `env:` 経由で `"$VAR"` 参照する。

### 5. CI コマンドのルート `package.json` 集約 & パッケージ移管時の追従

- **NG**: YAML 内に生コマンド直書き、またはスクリプト移管後に旧パッケージ参照（`pnpm --filter <old> run ...`）を放置して `ERR_PNPM_RECURSIVE_RUN_NO_SCRIPT` で即死。
- **OK**: ルート `package.json` の scripts（例: `convex:deploy:dry-run`）を呼ぶ。スクリプト移管時は `.github/workflows/*.yml` を grep して即時追従する。

### 6. 環境別デプロイキーの完全分離（fail-fast）

- **NG**: 本番とステージングで `CONVEX_DEPLOY_KEY` を共有、または `|| secrets.CONVEX_DEPLOY_KEY` のフォールバックを置く。
- **OK**: 本番は `CONVEX_DEPLOY_KEY`、ステージング・CI（`convex-dry-run`）は `CONVEX_STAGING_DEPLOY_KEY` に完全分離し、未設定時は fail-fast させる。

### 7. マルチジョブ間の動的 URL 伝播不足と Teardown 例外握りつぶし

- **NG**: 前段ジョブが `.env` に書いた動的 `VITE_CONVEX_URL` を後続ジョブへ渡さず、`auth.teardown.ts` の例外を `catch` で握りつぶしてゾンビデータを残す。
- **OK**: `$GITHUB_OUTPUT` → ジョブ `outputs` → 後続 `inputs`/`env` で明示伝播し、Teardown 例外は失敗として表面化させる。

### 8. CI 支援スクリプトでのシェル文字列結合（CWE-78）

- **NG**: `execSync(\`pnpm exec convex env set --from-file ${JSON.stringify(filePath)}\`)`（シェル展開リスク）。
- **OK**: `execFileSync` と引数配列でシェルを介さず実行（Windows pnpm v12 では `.js` 判定ヘルパー `runPnpm` 経由）。

### 9. リリース配布物へのダミー環境変数流用禁止

- **NG**: `release-extension.yml` に CI テスト用の `dummy_key` をハードコードして配布 ZIP をビルド。
- **OK**: 配布物ビルドは GitHub Secrets / Variables から本番値を注入する。

### 10. `postinstall`（`wxt prepare` 等）の環境変数不足とジョブレベル `env:` 上書き事故

- **NG**: (1) `pnpm install` で必須環境変数が未供給で ZodError 即死、(2) 対策としてジョブ全体 `env:` にダミー値を置き、後続の `vercel build` や本番 `convex deploy` を汚染。
- **OK**: **Scoped Env 原則** — `postinstall` 用の環境変数は `Install dependencies` ステップの `env:` のみに局所配置する。

### 11. `contents: write` のトークン永続化防止 & Artifacts 二重 ZIP / 隠しディレクトリ除外

- **NG**: `persist-credentials` 未指定（CWE-200）、`actions/upload-artifact` に `*.zip` を渡して二重 ZIP 化、`.output` 等の隠しディレクトリに `include-hidden-files: true` を付け忘れ空振り、`pull_request` の `github.ref_name`（スラッシュ含み）を Artifact 名に使う。
- **OK**: `persist-credentials: false`、展開ディレクトリ（`apps/extension/.output/chrome-mv3`）＋ `include-hidden-files: true`、PR 時は `poohma-extension-pr<番号>` 命名かつ Release アップロードをスキップ。タグリリース時は `gh release view` で存在確認して `create` / `upload` 分岐。

### 12. Convex `auth.config.ts` の環境変数参照による Preview クラッシュ

- **NG**: `auth.config.ts` で `process.env.XXX` を参照し、初回 Preview Deployment で未設定クラッシュさせる（または本番・ステージング両方を配列併記して境界を破壊する）。
- **OK**: リポジトリ上はステージング用静的リテラル（`poohma-staging`）に固定し、`deploy-production.yml` のみデプロイ直前に `pnpm --filter @poohma/backend run auth:switch production` で本番用（`poohma`）へ切り替える。
- **参照**: `packages/backend/convex/auth.config.ts`, `.github/workflows/deploy-production.yml`

### 13. Playwright E2E コンテナ実行とバージョン自動同期

- **NG**: Ubuntu ランナーで毎回 `playwright install-deps` を走らせ 3〜6 分遅延させる、または YAML にタグ直書きして乖離する。
- **OK**: `apps/web/package.json` で `@playwright/test` を完全固定し、先行ジョブ（`sparse-checkout` + `jq`）でバージョン抽出して `mcr.microsoft.com/playwright:v<ver>-noble` コンテナ（`options: --ipc=host` 必須）へ動的注入する。

### 14. GitHub Actions Lockfile（`actions.lock`）の同期義務

- **OK**: ワークフローで `uses:` を追加・更新したら必ず `gh actions-lock` → `gh actions-lock --verify` → `pnpm lint:workflows` を実行し、YAML と `.github/workflows/actions.lock` をセットでコミットする。

### 15. `pnpm/setup@v3` と `package.json` によるランタイム一元管理

- **NG**: 各 YAML に `actions/setup-node` や pnpm バージョンを重複記述、`install: false` を付け忘れ `postinstall` 即死、`npm install --global` で `$PATH` 不通。
- **OK**: ルート `package.json` の `packageManager` / `devEngines.runtime` を SSoT とし、YAML は `uses: pnpm/setup@v3.1.2` + `with: install: false`。グローバル CLI は `pnpm add --global` を使う。

### 16. `microcms-typegen check` と Biome 自動整形の競合・API キー権限

- **NG**: 自動生成 `packages/shared/src/types/microcms.d.ts` を手動編集・Biome 整形して `check:cms` が `Out of date` で失敗、またはマネジメント API「API情報の取得」権限なしで HTTP 403。
- **OK**: ルート `biome.json` の `files.includes` で `!**/packages/shared/src/types/microcms.d.ts` を除外。変更時は `pnpm run typegen:cms` → `pnpm check` → `pnpm run check:cms` の順で確認。
- **参照**: `packages/shared/microcms-typegen.config.ts`, `biome.json`, `.github/workflows/ci.yml`
