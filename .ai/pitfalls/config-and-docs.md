# Pitfalls: 設定・外部 API・ドキュメント運用

Biome、環境変数、CSP、Google Picker、ドキュメント記述規約における落とし穴。

### Biome の Markdown 非対応と `.cloudflare` 除外

- **NG**: `pnpm check` で `.ai/*.md` / `.docs/*.md` の整形やリンク切れを検証できたと思い込む、または `vcs.useIgnoreFile: false` のパッケージで `.cloudflare` 生成型に Biome が干渉する。
- **OK**: Biome 2.x は Markdown をチェックしないため参照整合性は `pnpm check:knowledge` で検証する。`workers/backup/biome.json` 等で `vcs.useIgnoreFile: false` を使う場合は `files.includes` に `"!.cloudflare"` を明示除外する。

### 環境変数追加時の CI 設定更新漏れ

- **NG**: `apps/web/src/env/client.ts` / `server.ts` に必須変数を追加し、`.github/workflows/ci.yml` にダミー値を追記し忘れて Zod エラーで CI 失敗する。
- **OK**: 必須環境変数の追加・変更時は必ず `.github/workflows/ci.yml` の該当ステップ `env:` へダミー値を同期する。

### 外部 UI / API 追加時の CSP 設定漏れ

- **NG**: iframe 埋め込み（Google Picker 等）や新規外部 API を追加し、CSP でブロックされる。
- **OK**: `apps/web/src/start.ts` の CSP ミドルウェアで iframe は `frame-src`、外部通信は `connect-src` にドメインを明示追加する。

### Google Picker API の共有ドライブとルート選択制約

- **NG**: 単一の `DocsView(ViewId.FOLDERS)` に `setEnableDrives(true)` を付けるとマイドライブが消える。またマイドライブ直下（root）は選択状態にできない。
- **OK**: マイドライブ用（`setParent("root")`）と共有ドライブ用（`setEnableDrives(true)`）の 2 つの独立 `DocsView` を登録する。

### コミット対象ドキュメントへのローカル絶対パス（`file:///`）混入

- **NG**: チャット返答用の `file:///c:/Users/...` を `GEMINI.md` や `.ai/*.md` に混入させ、リンク切れとローカル環境名漏洩を起こす。
- **OK**: リポジトリ内のリンクは必ず相対パス（`./.ai/...`, `../...`）で記述する。

### 対象読者（AI / 人間開発者 / 家族ユーザー）別の文体棲み分け

- **NG**: 静的リントの点数目的で `.ai/` を平文化して解読精度を落としたり、コンシューマ向け UI の親しみやすい口語（「保存しなくてOK」等）を硬直な BtoB 調にする。
- **OK**: (1) `.ai/` と `GEMINI.md` は AI の正確性・高密度構造優先、(2) `.docs/` は人間開発者の可読性優先、(3) UI は家族向けの親しみやすさを維持する。
- **参照**: `apps/web/src/routes/(public)/index.tsx`, `.docs/features.md`, `GEMINI.md`
