import { type StatusResult, simpleGit } from "simple-git";
import { findRepoRoot } from "./repo-root.js";

const ROOT_DIR = findRepoRoot();

interface Rule {
  name: string;
  pattern: RegExp;
  level: "REQUIRED" | "RECOMMENDED" | "CHECK_IF_SPEC_CHANGED";
  docs: string[];
  description: string;
}

const RULES: Rule[] = [
  {
    name: "スキーマ・テーブル構成",
    pattern:
      /^(packages\/backend\/convex\/(schema\.ts|.*schema.*\.ts)|packages\/shared\/src\/schemas\/.*)$/,
    level: "REQUIRED",
    docs: [".docs/code-design.md", ".ai/domain.md"],
    description:
      "テーブル定義、フィールド追加、型変更、インデックス変更、共有スキーマ",
  },
  {
    name: "Convex 関数 / Server Functions",
    pattern:
      /^(packages\/backend\/convex\/(?!schema\.ts).*\.ts|apps\/web\/src\/.*\.(function|functions)\.ts)$/,
    level: "RECOMMENDED",
    docs: [".docs/code-design.md", ".ai/architecture.md"],
    description: "API/関数の追加・改名、認可ビルダー、クエリ変更",
  },
  {
    name: "暗号化・鍵階層・E2EE",
    pattern:
      /^(packages\/crypto\/src\/.*|apps\/web\/src\/lib\/(biometric|recovery-kit)\.ts|apps\/web\/src\/components\/Passcode.*)$/,
    level: "REQUIRED",
    docs: [
      ".docs/code-design.md",
      ".docs/security/e2ee.md",
      ".docs/security/security-model.md",
      ".docs/security/threat-model.md",
      ".ai/invariants.md",
      ".ai/pitfalls/crypto-e2ee.md",
    ],
    description: "鍵導出、DEK/MasterKey、E2EE境界、暗号化ストレージ",
  },
  {
    name: "認証イベント・セッション・ログイン",
    pattern:
      /^(apps\/web\/src\/services\/auth.*|apps\/web\/src\/hooks\/useConvexFirebaseAuth\.ts|apps\/web\/src\/components\/AuthProvider\.tsx|packages\/backend\/convex\/auth\.config\.ts)$/,
    level: "REQUIRED",
    docs: [
      ".docs/code-design.md",
      ".docs/security/security-model.md",
      ".ai/invariants.md",
      ".ai/pitfalls/auth-session.md",
    ],
    description:
      "Firebase Auth、Session Cookie、トークン更新、ログイン/ログアウト",
  },
  {
    name: "UI体験・画面・ルーティング",
    pattern: /^apps\/(web|admin)\/src\/(routes|components)\/.*$/,
    level: "CHECK_IF_SPEC_CHANGED",
    docs: [
      ".docs/features.md",
      ".docs/requirements.md",
      ".docs/DESIGN.md",
      ".ai/pitfalls/frontend-react.md",
    ],
    description: "画面構成、ボタン配置、ユーザー操作フロー、UX要件",
  },
  {
    name: "Chrome 拡張機能",
    pattern: /^apps\/extension\/(entrypoints|components|lib)\/.*$/,
    level: "CHECK_IF_SPEC_CHANGED",
    docs: [".docs/features.md", ".ai/pitfalls/extension.md"],
    description: "拡張機能 UI・認証連携・フォーム解析・URL照合",
  },
  {
    name: "バックアップワーカー",
    pattern: /^workers\/backup\/src\/.*$/,
    level: "CHECK_IF_SPEC_CHANGED",
    docs: [".ai/architecture.md"],
    description: "Cloudflare Workers + R2 バックアップ構成",
  },
  {
    name: "CI/CD ワークフロー",
    pattern: /^\.github\/workflows\/.*\.ya?ml$/,
    level: "REQUIRED",
    docs: [".ai/invariants.md", ".ai/pitfalls/workflow-ci.md"],
    description: "GitHub Actions、テスト・デプロイパイプライン、Actionlint",
  },
  {
    name: "テスト・E2E",
    pattern:
      /^(apps\/(web|extension)\/(tests|e2e)\/.*|packages\/backend\/tests\/.*|.*vitest.*|.*playwright.*)$/,
    level: "CHECK_IF_SPEC_CHANGED",
    docs: [".ai/testing.md", ".ai/pitfalls/e2e-testing.md"],
    description: "テスト構造、E2Eテストケース、テストハーネス",
  },
];

const cliArgs = process.argv.slice(2);
let baseRef: string | null = null;
let isCiMode = false;

for (let i = 0; i < cliArgs.length; i++) {
  if (cliArgs[i] === "--base" && cliArgs[i + 1]) {
    baseRef = cliArgs[i + 1] ?? null;
    i++;
  } else if (cliArgs[i] === "--ci") {
    isCiMode = true;
  }
}

async function getChangedFiles(
  targetBaseRef: string | null,
): Promise<string[]> {
  try {
    const git = simpleGit(ROOT_DIR);
    const files = new Set<string>();

    if (targetBaseRef) {
      try {
        const diffSummary = await git.diffSummary([
          `${targetBaseRef}...HEAD`,
          "--name-only",
          "--no-renames",
        ]);
        for (const file of diffSummary.files) {
          files.add(file.file.replace(/\\/g, "/"));
        }
      } catch (diffErr) {
        if (isCiMode) {
          console.error(
            `❌ Doc-Sync CI 検査失敗: ベース ${targetBaseRef} との差分取得に失敗しました。`,
            diffErr,
          );
          process.exit(1);
        }
        console.warn(
          `⚠️ Warning: Failed to diff against base ${targetBaseRef}, falling back to status only:`,
          diffErr,
        );
      }
    }

    const status: StatusResult = await git.status();

    for (const file of status.files) {
      if (file.path) {
        files.add(file.path.replace(/\\/g, "/"));
      }
    }

    for (const item of status.renamed) {
      if (item.from) files.add(item.from.replace(/\\/g, "/"));
      if (item.to) files.add(item.to.replace(/\\/g, "/"));
    }

    return Array.from(files);
  } catch (error) {
    console.error("❌ Failed to get git status:", error);
    process.exit(1);
  }
}

async function runDocSyncCheck(): Promise<void> {
  console.log("📋 Checking Doc-Sync requirements for current git changes...\n");

  const changedFiles = await getChangedFiles(baseRef);

  if (changedFiles.length === 0) {
    console.log("✨ No working tree or branch changes detected.");
    return;
  }

  console.log(
    `Found ${changedFiles.length} modified/untracked file(s) (base: ${baseRef || "working tree"}).\n`,
  );

  const requiredDocs = new Map<string, { level: string; reasons: string[] }>();

  for (const file of changedFiles) {
    for (const rule of RULES) {
      if (rule.pattern.test(file)) {
        for (const doc of rule.docs) {
          const existing = requiredDocs.get(doc);
          if (!existing) {
            requiredDocs.set(doc, {
              level: rule.level,
              reasons: [`${rule.name} (${file})`],
            });
          } else {
            // REQUIRED は CHECK_IF_SPEC_CHANGED より優先
            if (
              rule.level === "REQUIRED" ||
              existing.level === "CHECK_IF_SPEC_CHANGED"
            ) {
              existing.level = rule.level;
            }
            if (existing.reasons.length < 3) {
              existing.reasons.push(`${rule.name} (${file})`);
            }
          }
        }
      }
    }
  }

  if (requiredDocs.size === 0) {
    console.log(
      "ℹ️ No specific document synchronization triggers matched for these changes.",
    );
    return;
  }

  console.log("=== Doc-Sync Analysis Matrix ===");

  let hasRequiredPending = false;

  for (const [doc, info] of requiredDocs.entries()) {
    const isModified = changedFiles.includes(doc);
    const statusIcon = isModified ? "✅ [同期済み]" : "⏳ [未更新]";

    let levelBadge = "";
    if (info.level === "REQUIRED") {
      levelBadge = "🔴 【更新が必須】";
      if (!isModified) hasRequiredPending = true;
    } else if (info.level === "RECOMMENDED") {
      levelBadge = "🟡 【更新を推奨】";
    } else {
      levelBadge = "⚪ 【仕様変更時は要確認】";
    }

    console.log(`\n${statusIcon} ${levelBadge}: ${doc}`);
    console.log(`   理由: ${info.reasons.join(", ")}`);
  }

  console.log("\n================================");

  if (hasRequiredPending) {
    console.log(
      "\n⚠️ 注意: 更新が必須と指定されているドキュメントに変更が含まれていません。",
    );
    console.log(
      "仕様変更や不変条件への影響がないか確認し、必要に応じてドキュメントを同期してください。",
    );
    if (isCiMode) {
      console.error(
        "\n❌ Doc-Sync CI 検査失敗: REQUIRED レベルのドキュメント未更新が検出されました。",
      );
      process.exit(1);
    }
  } else {
    console.log(
      "\n✨ すべての必須ドキュメントが更新されているか、または軽微な変更のみです。",
    );
  }
}

await runDocSyncCheck();
