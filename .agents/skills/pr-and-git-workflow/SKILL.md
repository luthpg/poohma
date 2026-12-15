---

name: pr-and-git-workflow
description: PoohMa のブランチ作成、Conventional Commits フォーマット、PR 作成テンプレート、追加修正・レビュー対応時の PR コメント投稿、および PowerShell 7 での安全な UTF-8 一時ファイル実行手順を標準化するスキル。コミット・PR作成・PRレビュー対応のプッシュ時に必ず参照する。
---

# PR & Git Workflow Skill (`pr-and-git-workflow`)

PoohMa における Git コミット・PR 作成・追加対応報告の標準フォーマットと、Windows PowerShell 7 での安全な実行手順を定義します。

## 1. ブランチ運用ルール

- **`main` への直接コミット・直接プッシュ厳禁**。PR は必ずレビューおよび CI の両方が通過してからマージする。
- 作業開始時は必ず `origin/main` から最新を取得してトピックブランチを作成する：
  - 命名規則: `<type>/<short-kebab-description>`（例: `feat/issue-151-quick-scope-filter`, `fix/extension-login-id`, `chore/ai-knowledge-token-optimization`）
- コミット前に必ず対象変更に応じた検証（`pnpm verify` / `pnpm test:e2e:local` / `pnpm lint:workflows` / `pnpm check:doc-sync` / `pnpm check:knowledge`）を通過させる。

## 2. コミットメッセージ規約（Conventional Commits）

### フォーマット

```text
<type>(<scope>): <日本語の簡潔な要約（50〜70字目安）>

- <なぜこの変更を行ったか（背景・目的）>
- <主な変更内容と影響範囲>
```

- **`<type>`**: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`
- **`<scope>`（任意・推奨）**: `web`, `admin`, `extension`, `backend`, `crypto`, `shared`, `knowledge`, `ci`, `deps`
- **Body**: 必ず日本語で「背景・目的」「変更内容・影響」を箇条書きで簡潔に記載する。

## 3. PR タイトル・本文フォーマット

### タイトル

Conventional Commits 形式に揃える（例: `chore(knowledge): AIナレッジ基盤のトークン効率最適化とPRワークフローのスキル化`）。

### 本文テンプレート

```markdown
## 概要

<!-- このPRで何を解決・改善するか（1〜3行） -->

## 変更内容

- **カテゴリA**: 変更点と意図
- **カテゴリB**: 変更点と意図

## 確認・検証結果

- [ ] `pnpm verify`（typecheck / check / test / build）
- [ ] `pnpm test:e2e:local`（または `pnpm test:e2e` / 該当しない場合は理由を明記）
- [ ] `pnpm lint:workflows`（ワークフロー変更時）
- [ ] `pnpm check:doc-sync` / `pnpm check:knowledge`

## 補足・関連 Issue

<!-- Closes #xxx、破壊的変更の有無、レビュアーへの確認事項など -->
```

## 4. 追加対応・レビュー修正時の PR コメント義務

PR 作成後に**追加コミット（レビュー指摘対応・CI修正・仕様微調整など）をプッシュした場合**は、レビュアー（人間・外部AI）が変更意図を追跡できるよう、**必ず対象 PR へ対応報告コメントを投稿**する。

- 外部レビュー指摘への対応時は、事前にユーザー合意を得た上で実装・プッシュし、コメントに **採用した修正** と **却下した指摘（PoohMa 不変条件・KISS原則に基づく根拠）** を明記する。
- コード差分を読む前に必ず `gh pr view --comments` で既存レビュー文脈を確認する。

### PR コメントテンプレート

```markdown
### 📝 追加対応・レビュー修正報告

対象コミット: `<commit-hash>`

#### 対応内容

- **[採用]** 指摘内容の要約 → 修正内容と対象ファイル
- **[却下]** 指摘内容の要約 → 却下根拠（例: `.ai/invariants.md` 第5節の生エラー非露出原則に抵触）

#### 再検証結果

- `pnpm verify`: Pass
- `pnpm check:knowledge` / `pnpm check:doc-sync`: Pass
```

## 5. PowerShell 7 安全実行手順（文字化け・エスケープ破壊防止）

PowerShell の `-m` 直接渡し・`--body` 直接渡し・パイプライン（`|`）・ダブルクォートヒアドキュメント（`@" ... "@`）は**厳禁**（日本語文字化けや、`` `a `` がベル文字 0x07 に化ける破壊事故を防ぐため）。

**必ずシングルクォートヒアドキュメント（`@' ... '@`）＋ BOM なし UTF-8 一時ファイルを経由**する。

### コミット実行テンプレート

```powershell
$commitMsg = @'
feat(auth): ログイン時のトークン再発行処理を追加

- トークン期限切れ時に自動でリフレッシュトークンを検証する処理を実装
- セッション切れによる意図しないログアウトを防止
'@
$tmp = [System.IO.Path]::GetTempFileName()
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($tmp, $commitMsg, $utf8NoBom)
try {
  git commit -F $tmp
} finally {
  Remove-Item -Path $tmp -Force
}
```

### PR 作成 / PR コメント投稿テンプレート

```powershell
$body = @'
## 概要
...
'@
$tmp = [System.IO.Path]::GetTempFileName()
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($tmp, $body, $utf8NoBom)
try {
  # PR 作成
  gh pr create --title "feat(scope): タイトル" --body-file $tmp
  # PR コメント投稿
  # gh pr comment <PR番号> --body-file $tmp
  # 既存コメント更新
  # gh api -X PATCH 'repos/{owner}/{repo}/issues/comments/<CommentId>' -F body=@$tmp
} finally {
  Remove-Item -Path $tmp -Force
}
```
