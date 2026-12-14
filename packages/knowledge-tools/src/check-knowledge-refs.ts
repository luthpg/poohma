import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { findRepoRoot } from "./repo-root.js";

interface ReferenceError {
  filePath: string;
  lineNumber: number;
  rawRef: string;
  normalizedPath: string;
}

const ROOT_DIR = findRepoRoot();
const AI_DIR = path.join(ROOT_DIR, ".ai");
const SKILLS_DIR = path.join(ROOT_DIR, ".agents", "skills");
const GEMINI_MD = path.join(ROOT_DIR, "GEMINI.md");

const gitIgnoreCache = new Map<string, boolean>();

/**
 * 指定されたパスが .gitignore 対象であるかを判定する。
 * CI環境等でチェックアウト直後に存在しない動的生成ファイル（例: e2e/.env.e2e-preview）の参照誤検知を防ぐ。
 */
function isPathGitIgnored(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/");
  const cached = gitIgnoreCache.get(normalized);
  if (cached !== undefined) {
    return cached;
  }

  try {
    execFileSync("git", ["check-ignore", "--quiet", "--", normalized], {
      cwd: ROOT_DIR,
      stdio: "ignore",
    });
    gitIgnoreCache.set(normalized, true);
    return true;
  } catch {
    gitIgnoreCache.set(normalized, false);
    return false;
  }
}

// Markdownファイルを再帰的に走査（pnpm外部スキルやgitignore対象を除外）
function getMarkdownFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith("pnpm-")) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(ROOT_DIR, fullPath);
    if (entry.isDirectory()) {
      if (isPathGitIgnored(relPath)) {
        continue;
      }
      files.push(...getMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      if (isPathGitIgnored(relPath)) {
        continue;
      }
      files.push(fullPath);
    }
  }

  return files;
}

// 参照パスの正規化（行番号、ハッシュ、末尾記号の除去）
function normalizeRef(raw: string): string {
  let clean = raw.trim();

  // 行番号・アンカーの除去 (:123, #L123, #section)
  clean = clean.replace(/#.*$/, "");
  clean = clean.replace(/:\d+(?::\d+)?$/, "");

  // 末尾の記号除去 (.,;:`'")] など)
  clean = clean.replace(/[.,;:`'")[\]]+$/, "");

  // 前後のクォートや括弧除去
  clean = clean.replace(/^[`'"]+|[`'"]+$/g, "");

  // エスケープされた括弧・バックスラッシュの復元 (\( -> (, \) -> ), \\ -> \)
  clean = clean.replace(/\\([\\()])/g, "$1");

  return clean.trim();
}

// リポジトリルート起点として扱う接頭辞
const ROOT_PREFIXES = [
  "apps/",
  "workers/",
  "packages/",
  ".docs/",
  ".ai/",
  ".github/",
  ".agents/",
];

function isRootRelative(ref: string): boolean {
  return ROOT_PREFIXES.some((prefix) => ref.startsWith(prefix));
}

// 対象となる参照パスのパターン（apps/, workers/, packages/, .docs/, .ai/, .github/, .agents/ 等）
const REF_PATTERNS = [
  // インラインコード: `apps/...` や `.docs/...`
  /`((?:apps|workers|packages|\.docs|\.ai|\.github|\.agents)\/[^`\s]+)`/g,
  // Markdownリンク: [...](path) または [...](path "title")（エスケープ引用符・エスケープ括弧対応）
  /\[[^\]]*\]\(((?:\\.|[^)\\\s])+)(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\([^)]*\)))?\)/g,
];

// 無視するキーワードやプレースホルダー
function shouldIgnore(ref: string): boolean {
  if (ref.includes("*") || ref.includes("<") || ref.includes(">")) return true;
  if (ref.includes("...") || ref.includes("${")) return true;
  if (
    ref.startsWith("http://") ||
    ref.startsWith("https://") ||
    ref.startsWith("mailto:") ||
    ref.startsWith("#")
  ) {
    return true;
  }
  return false;
}

function checkReferences(): void {
  console.log(
    "🔍 Scanning GEMINI.md, .ai/**/*.md, and .agents/skills/**/*.md for references...",
  );

  if (!fs.existsSync(AI_DIR)) {
    console.error(`❌ .ai directory not found: ${AI_DIR}`);
    process.exit(1);
  }

  const files: string[] = [];
  if (fs.existsSync(GEMINI_MD)) {
    files.push(GEMINI_MD);
  }
  files.push(...getMarkdownFiles(AI_DIR));
  if (fs.existsSync(SKILLS_DIR)) {
    files.push(...getMarkdownFiles(SKILLS_DIR));
  }
  const errors: ReferenceError[] = [];
  let totalRefs = 0;

  for (const file of files) {
    const content = fs.readFileSync(file, "utf-8");
    const lines = content.split("\n");

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const lineNumber = i + 1;

      for (const pattern of REF_PATTERNS) {
        pattern.lastIndex = 0;
        let match: RegExpExecArray | null = pattern.exec(line);

        while (match !== null) {
          const rawRef = match[1];
          if (rawRef && !shouldIgnore(rawRef)) {
            const cleanRef = normalizeRef(rawRef);
            if (cleanRef && !shouldIgnore(cleanRef)) {
              totalRefs++;

              let resolvedPath: string;
              if (isRootRelative(cleanRef)) {
                resolvedPath = path.resolve(ROOT_DIR, cleanRef);
              } else {
                // 通常の相対パス（workflows/..., pitfalls/..., ./..., ../... 等）はファイルのディレクトリ起点
                resolvedPath = path.resolve(path.dirname(file), cleanRef);
              }

              if (!fs.existsSync(resolvedPath)) {
                const relPath = path.relative(ROOT_DIR, resolvedPath);
                // .gitignore 対象ファイル（動的生成されるenvファイル等）が存在しない場合は除外
                if (isPathGitIgnored(relPath)) {
                  match = pattern.exec(line);
                  continue;
                }

                errors.push({
                  filePath: path.relative(ROOT_DIR, file),
                  lineNumber,
                  rawRef,
                  normalizedPath: relPath,
                });
              }
            }
          }
          match = pattern.exec(line);
        }
      }
    }
  }

  console.log(
    `\nChecked ${totalRefs} references across ${files.length} markdown files (GEMINI.md, .ai/, .agents/skills/)`,
  );

  if (errors.length > 0) {
    console.error(
      `\n❌ Found ${errors.length} broken reference(s) (potential knowledge staleness):\n`,
    );
    for (const err of errors) {
      console.error(
        `  ${err.filePath}:${err.lineNumber}\n    Reference: "${err.rawRef}"\n    Resolved:  "${err.normalizedPath}" (Not found)\n`,
      );
    }
    console.error(
      "Please update or remove broken references in AI knowledge files to prevent AI misdirection.",
    );
    process.exit(1);
  } else {
    console.log(
      "✅ All references in GEMINI.md, .ai/, and .agents/skills/ are valid! No broken references found.\n",
    );
  }
}

checkReferences();
