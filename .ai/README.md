# PoohMa AI Knowledge Base (`.ai/`)

AI Agent がオンデマンドで参照するプロジェクト固有の圧縮知識ベース。

## 1. 役割分担と Source of Truth 優先順位

- **`GEMINI.md`**: 常時ロードされる最小ガードレール・コマンド・ルーティング起点（100行以内）。
- **`.ai/`**: AI 向けに圧縮・ドメイン分割された実践知識（各ファイル 200行以内目安）。
- **`.agents/skills/`**: 定型作業（PR/Git操作、依存関係更新）の専門手順書。
- **`.docs/`**: 人間向けの正規仕様・設計書・ADR・脅威モデル（必要セクションのみ部分参照）。

**矛盾時の優先順位**: (1) ユーザーの明示決定 ＞ (2) `.docs/security/threat-model.md` ＞ (3) 現行プロダクション実装 ＞ (4) `.docs/` 最新仕様 ＞ (5) Git履歴・Issue/PR ＞ (6) `.ai/` 既存記述

## 2. ディレクトリ構成

```text
.ai/
├── README.md                  # 本ファイル（設計思想・優先順位・構成）
├── architecture.md            # システム構造、認証4層・E2EE鍵階層、主要 SSoT
├── invariants.md              # 破壊厳禁の不変条件（E2EE・認可・生エラー非露出・CI）
├── domain.md                  # ドメイン相関、状態遷移、アクセス権マトリクス
├── patterns.md                # 再利用可能な実装パターン索引
├── decisions.md               # 主要設計判断（ADR 要約）
├── testing.md                 # テスト構成・実行ルール・基本パターン
├── pitfalls.md                # ドメイン別 Pitfalls 索引・キーワード逆引き
├── workflows/
│   ├── context-selection.md   # タスク種別→必読ファイル（SSoT）
│   ├── knowledge-feedback.md  # Human-in-the-Loop 知見還元・圧縮規約
│   ├── doc-sync.md            # コミット前ドキュメント横断同期ゲート
│   ├── one-shot-migration.md  # Convex ワンショット移行手順
│   ├── test-refactoring.md    # テスト削減・統合基準
│   └── cms-review.md          # microCMS コンテンツレビュー手順
└── pitfalls/
    ├── review-and-guardrails.md
    ├── backend-convex.md
    ├── auth-session.md
    ├── crypto-e2ee.md
    ├── frontend-react.md
    ├── extension.md
    ├── e2e-testing.md
    ├── workflow-ci.md
    ├── environment-shell.md
    └── config-and-docs.md
```

## 3. 更新・圧縮ルール（トークン浪費防止）

- **記録すべきもの**: 新たな不変条件、外部レビュー却下パターン、アーキテクチャ・設計判断、再発性のある技術的罠。
- **記録禁止**: 一時的デバッグ結果、`.docs/` の丸写し、長い物語調の経緯、根拠のない推測。
- **機械検証 (`packages/knowledge-tools`)**:
  - `pnpm check:knowledge`: `.ai/`, `GEMINI.md`, `.agents/skills/` 内の参照切れ検証。
  - `pnpm check:doc-sync`: Git 差分から同期すべき `.docs/` / `.ai/` を判定。
