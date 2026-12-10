import { parse } from "tldts";

export type UrlMatchType = "exact" | "related" | "none";

export type DomainRankTier = 1 | 2 | 3;

export interface DomainRankResult {
  tier: DomainRankTier;
  matchedLabels: number;
}

interface ParsedHttpUrl {
  protocol: "http:" | "https:";
  host: string;
  port: string;
}

/**
 * http / https URL を単一パスで検証・正規化パースする内部ヘルパー
 * - http / https スキームのみ許可
 * - ホスト名を小文字化し、3ラベル以上の場合のみ先頭の "www." を除去 (www.com 等の2ラベル縮退を防止)
 * - 標準ポート (http:80, https:443) および未指定時は WHATWG URL 仕様により port === ""
 */
function parseHttpUrl(
  urlString: string | null | undefined,
): ParsedHttpUrl | null {
  if (!urlString) return null;
  try {
    const url = new URL(urlString.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    let host = url.hostname.toLowerCase();
    if (host.startsWith("www.") && host.includes(".", 4)) {
      host = host.slice(4);
    }
    if (host.length === 0) {
      return null;
    }
    return {
      protocol: url.protocol,
      host,
      port: url.port,
    };
  } catch {
    return null;
  }
}

/**
 * URL からプロトコル (http: または https:) を抽出
 */
export function extractProtocol(
  urlString: string | null | undefined,
): string | null {
  return parseHttpUrl(urlString)?.protocol ?? null;
}

/**
 * 閲覧中ページのプロトコルと保存レコードのプロトコルが安全に互換か判定する
 * - 同一スキーム (https: === https:, http: === http:) は許可
 * - 保存が http: で閲覧中が https: へのセキュア昇格は許可 (HSTS / HTTPS リダイレクト対応)
 * - 保存が https: で閲覧中が http: へのダウングレードは SSL Stripping / MITM 防止のため拒否
 */
export function isCompatibleProtocol(
  pageProto: string | null | undefined,
  recordProto: string | null | undefined,
): boolean {
  if (
    (pageProto !== "http:" && pageProto !== "https:") ||
    (recordProto !== "http:" && recordProto !== "https:")
  ) {
    return false;
  }
  if (pageProto === recordProto) {
    return true;
  }
  return recordProto === "http:" && pageProto === "https:";
}

/**
 * URL から正規化されたホスト名を取得
 * - http / https スキームのみ許可
 * - 小文字化
 * - 3ラベル以上の場合のみ先頭の "www." を除去 (www.com 等はそのまま維持)
 * - ポート・パス・クエリ・フラグメントは除外
 */
export function normalizeHostname(
  urlString: string | null | undefined,
): string | null {
  return parseHttpUrl(urlString)?.host ?? null;
}

/**
 * 閲覧中URLとレコードURLのドメイン一致度を段階評価する
 *
 * @returns
 * - tier 1: 完全一致 (正規化ホストが一致)
 * - tier 2: メインドメイン一致 (同じ eTLD+1 で、保存URLの正規化ホストがルートドメイン)
 * - tier 3: 一部サブドメイン一致 (同じ eTLD+1 で、後方から連続して一致するラベル数 matchedLabels を付与)
 * - 不一致または不正URL、非互換スキーム (https -> http 降格等) の場合は null
 */
export function rankRecordUrl(
  pageUrl: string | null | undefined,
  recordUrl: string | null | undefined,
): DomainRankResult | null {
  const page = parseHttpUrl(pageUrl);
  const record = parseHttpUrl(recordUrl);
  if (!page || !record) {
    return null;
  }

  // スキーム検証（同一スキーム、または保存 http: -> 閲覧 https: のセキュア昇格のみ許可）
  if (!isCompatibleProtocol(page.protocol, record.protocol)) {
    return null;
  }

  const pageHost = page.host;
  const recordHost = record.host;

  // 1. 完全一致 (tier 1): eTLD+1 を持たないホスト (localhost / IPアドレス / 単一ラベル等) も同一ホストなら tier 1
  if (pageHost === recordHost) {
    return {
      tier: 1,
      matchedLabels: pageHost.split(".").length,
    };
  }

  try {
    const pageParsed = parse(pageHost, { allowPrivateDomains: true });
    const recordParsed = parse(recordHost, { allowPrivateDomains: true });

    if (
      !pageParsed.domain ||
      !recordParsed.domain ||
      pageParsed.domain.toLowerCase() !== recordParsed.domain.toLowerCase()
    ) {
      return null;
    }

    const rootDomain = recordParsed.domain.toLowerCase();

    // 2. メインドメイン一致 (tier 2: 保存URLの正規化ホストがルートドメイン)
    if (recordHost === rootDomain) {
      return {
        tier: 2,
        matchedLabels: rootDomain.split(".").length,
      };
    }

    // 3. 一部サブドメイン一致 (tier 3: 右端から連続して一致するラベル数を数える)
    const pageLabels = pageHost.split(".");
    const recordLabels = recordHost.split(".");
    let matchedLabels = 0;
    const minLen = Math.min(pageLabels.length, recordLabels.length);
    for (let i = 1; i <= minLen; i++) {
      if (
        pageLabels[pageLabels.length - i] ===
        recordLabels[recordLabels.length - i]
      ) {
        matchedLabels++;
      } else {
        break;
      }
    }

    return {
      tier: 3,
      matchedLabels,
    };
  } catch {
    return null;
  }
}

/**
 * レコード配列を閲覧中URLに対するドメイン一致度順（tier 昇順 → matchedLabels 降順 → 安定ソート）でソート
 */
export function sortByDomainRank<T extends { url?: string | null }>(
  records: T[],
  pageUrl: string | null | undefined,
): T[] {
  if (!pageUrl) return [];

  interface RankedItem {
    record: T;
    rank: DomainRankResult;
    index: number;
  }

  const ranked: RankedItem[] = [];

  records.forEach((record, index) => {
    if (!record.url) return;
    const rank = rankRecordUrl(pageUrl, record.url);
    if (rank !== null) {
      ranked.push({ record, rank, index });
    }
  });

  ranked.sort((a, b) => {
    // 1. tier 昇順 (1 -> 2 -> 3)
    if (a.rank.tier !== b.rank.tier) {
      return a.rank.tier - b.rank.tier;
    }
    // 2. matchedLabels 降順 (4 -> 3)
    if (a.rank.matchedLabels !== b.rank.matchedLabels) {
      return b.rank.matchedLabels - a.rank.matchedLabels;
    }
    // 3. 元インデックス順（安定ソート）
    return a.index - b.index;
  });

  return ranked.map((item) => item.record);
}

/**
 * 現在の閲覧ページURLと、保存されているレコードURLを照合する（自動入力安全性判定用）
 *
 * @returns
 * - "exact": 正規化ホスト（先頭 www. 除去）およびポートが一致し、スキームが互換 (例: https://www.example.com と https://example.com/login)
 * - "related": 同一の登録可能ドメイン (eTLD+1, PSL Private Domain 分離済み) の別サブドメインかつポート一致・スキーム互換 (例: https://accounts.google.com と https://google.com)
 * - "none": ドメインが異なる、ポート不一致、PSL Private Domain 越境、https -> http ダウングレード、または無効なURL
 */
export function matchRecordUrl(
  pageUrl: string | null | undefined,
  recordUrl: string | null | undefined,
): UrlMatchType {
  const page = parseHttpUrl(pageUrl);
  const record = parseHttpUrl(recordUrl);
  if (!page || !record) {
    return "none";
  }

  if (!isCompatibleProtocol(page.protocol, record.protocol)) {
    return "none";
  }

  // ポート番号が異なる場合は別サービスへの誤入力防止のため不一致とする (例: localhost:3000 vs localhost:4000)
  if (page.port !== record.port) {
    return "none";
  }

  // 1. 正規化ホスト一致 (先頭 www. 吸収済み)
  if (page.host === record.host) {
    return "exact";
  }

  // 2. 登録可能ドメイン (eTLD+1, PSL Private Domain 境界考慮) 照合
  try {
    const pageParsed = parse(page.host, { allowPrivateDomains: true });
    const recordParsed = parse(record.host, { allowPrivateDomains: true });

    if (
      pageParsed.domain &&
      recordParsed.domain &&
      pageParsed.domain.toLowerCase() === recordParsed.domain.toLowerCase()
    ) {
      return "related";
    }
  } catch {
    return "none";
  }

  return "none";
}

/**
 * 照合結果がログインIDの自動入力補助 (FILL_LOGIN_ID) の対象として安全か判定
 * - "exact": 正規化ホスト・ポート一致（同一スキームまたは http -> https 昇格）
 * - "related": 同一の登録可能ドメイン (eTLD+1, PSL Private Domain 分離済み) 内の関連サブドメイン
 * - Zero DOM Pollution 設計により Side Panel でのユーザー明示クリック時のみログインIDを入力（パスワードは非取扱）
 * - 別ドメイン・PSL Private Domain 越境・ポート不一致・https -> http 降格は matchRecordUrl 側で "none" となり除外
 */
export function isEligibleForIdFill(matchType: UrlMatchType): boolean {
  return matchType === "exact" || matchType === "related";
}
