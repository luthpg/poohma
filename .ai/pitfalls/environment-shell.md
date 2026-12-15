# Pitfalls: 実行環境 & シェル (PowerShell 7 / Windows)

PowerShell 7（pwsh / Windows）および Node.js / pnpm 実行環境における落とし穴と回避法。

### `&&` 演算子と丸括弧 `()` / `$` を含むパス

- **OK**: PowerShell 7 は `cmd1 && cmd2` に対応。`(app)` や `$id` を含むパスは必ずシングルクォートで囲む（例: `git add 'apps/web/src/routes/(app)/records/$id.tsx'`）。

### 日本語コミットメッセージ・PR 本文の文字化け・BOM 混入・`@" ... "@` ベル文字化事故

- **適用範囲**: 日本語のコミットメッセージ・PR 本文・PR コメントを `git` / `gh` に渡す場合（通常の PowerShell コマンドやパイプライン全般には適用しない）。
- **NG**: `git commit -m` / `gh pr create --body` 等への直接渡し、標準入力パイプライン（`|`）での日本語テキスト渡し、`[System.Text.Encoding]::UTF8`（BOM 付与）、**ダブルクォートヒアドキュメント（`@" ... "@`）**（`` `a `` がベル文字 `0x07` に化け `` `apps `` が `◆pps` に破壊される）。
- **OK**: `git` / `gh` へ日本語テキストを渡す際は、**シングルクォートヒアドキュメント（`@' ... '@`）＋ BOM なし UTF-8（`New-Object System.Text.UTF8Encoding $false`）の一時ファイル**（`-F` / `--body-file`）経由で実行する。
- **参照**: `.agents/skills/pr-and-git-workflow/SKILL.md`

### Playwright `open` CLI と Web サーバーのライフサイクル分離

- **NG**: `playwright test` 終了後に `playwright open` を実行して `Could not connect to server` になる。
- **OK**: 対話プレビュー時はサーバー起動・ヘルスチェック・ブラウザ起動・プロセスツリー終了（`taskkill /pid <pid> /T /F`）を一括管理する専用スクリプトを使う。

### Windows Node.js の `spawn({ shell: true })` とスペース含む引数

- **NG**: `shell: true` で配列引数（`['--device=iPhone 17']`）を渡しスペース分割エラー＋`DEP0190` 警告。
- **OK**: シェルを介さない `execFileSync` 構成にするか、単一コマンド文字列で明示ダブルクォートする。

### ローカル HTTPS ヘルスチェックでの証明書検証無効化（CWE-295）

- **NG**: 自己署名証明書の起動待機に `https.get(..., { rejectUnauthorized: false })` を使い CodeQL 指摘を受ける。
- **OK**: TLS を通さない `net.Socket` の TCP ポート疎通確認（`socket.connect(port, 'localhost')`）を使う。

### WXT 拡張機能のフラット構成と shadcn 整合性

- **OK**: `apps/extension` は `src/` を置かずルート直下に `entrypoints/`, `components/`, `lib/`, `styles/` を配置するフラット構成を維持し、WXT と shadcn の `@/` エイリアスをゼロコンフィグで整合させる。

### Windows + pnpm v12 の `npm_execpath` 起動エラー（`ERR_UNKNOWN_FILE_EXTENSION`）

- **NG**: `execFileSync(process.execPath, [process.env.npm_execpath, ...args])` で `pnpm.exe` を Node.js に渡してクラッシュ。
- **OK**: `/\.[cm]?js$/i` で `.js` かバイナリかを判定する共通ヘルパー `runPnpm` を経由し、バイナリ時は直接 `execFileSync(pnpmExecPath, args)` で実行する。
