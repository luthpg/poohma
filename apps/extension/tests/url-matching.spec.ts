import {
  isEligibleForIdFill,
  matchRecordUrl,
  sortByDomainRank,
} from "@poohma/shared/utils/url-matcher";
import { describe, expect, it } from "vitest";

describe("Extension URL Matching Logic", () => {
  it("matches identical hosts and www. variants with exact", () => {
    expect(
      matchRecordUrl("https://github.com/login", "https://github.com"),
    ).toBe("exact");
    expect(
      matchRecordUrl("https://example.com/login", "https://www.example.com"),
    ).toBe("exact");
    expect(
      matchRecordUrl("https://www.example.com/login", "https://example.com"),
    ).toBe("exact");
  });

  it("matches subdomain to root domain with related", () => {
    expect(
      matchRecordUrl(
        "https://accounts.google.com/signin",
        "https://google.com",
      ),
    ).toBe("related");
    expect(
      matchRecordUrl("https://mail.google.com", "https://accounts.google.com"),
    ).toBe("related");
  });

  it("prevents crossing public suffix boundaries (e.g. github.io) returning none", () => {
    expect(
      matchRecordUrl(
        "https://user-a.github.io/app",
        "https://user-b.github.io/app",
      ),
    ).toBe("none");
  });

  it("filters and sorts service records correctly with domain rank including http->https upgrade", () => {
    const currentTabUrl = "https://sub.example.com/login";
    const records = [
      { id: "1", title: "Example Root", url: "https://example.com" }, // tier 2
      { id: "2", title: "Other Service", url: "https://other.com" }, // none
      {
        id: "3",
        title: "Example Sub",
        url: "https://sub.example.com/dashboard", // tier 1
      },
      {
        id: "4",
        title: "Legacy HTTP Root",
        url: "http://example.com", // tier 2 (http -> https 昇格許可)
      },
    ];

    const sorted = sortByDomainRank(records, currentTabUrl);
    expect(sorted).toHaveLength(3);
    // 完全一致 (3) がメインドメイン一致 (1, 4) より優先されること
    expect(sorted.map((m) => m.id)).toEqual(["3", "1", "4"]);
  });

  it("ID自動入力補助は正規化ホスト一致・同一eTLD+1サブドメイン・http->https昇格を許可し、ポート違い・PSL越境・別ドメイン・https->http降格を拒否すること", () => {
    // 同一ホスト・www. 吸収 -> 許可
    const exactMatch = matchRecordUrl(
      "https://example.com/login",
      "https://www.example.com/settings",
    );
    expect(exactMatch).toBe("exact");
    expect(isEligibleForIdFill(exactMatch)).toBe(true);

    // 同一 eTLD+1 の別サブドメイン (related) -> 許可
    const relatedMatch = matchRecordUrl(
      "https://accounts.google.com/signin",
      "https://google.com",
    );
    expect(relatedMatch).toBe("related");
    expect(isEligibleForIdFill(relatedMatch)).toBe(true);

    // 保存 http -> 閲覧 https (セキュア昇格) -> 許可
    const upgradeExact = matchRecordUrl(
      "https://example.com/login",
      "http://example.com",
    );
    expect(upgradeExact).toBe("exact");
    expect(isEligibleForIdFill(upgradeExact)).toBe(true);

    const upgradeRelated = matchRecordUrl(
      "https://login.example.com",
      "http://example.com",
    );
    expect(upgradeRelated).toBe("related");
    expect(isEligibleForIdFill(upgradeRelated)).toBe(true);

    // 保存 https -> 閲覧 http (ダウングレード) -> 不許可
    const downgradeMatch = matchRecordUrl(
      "http://example.com/login",
      "https://example.com",
    );
    expect(downgradeMatch).toBe("none");
    expect(isEligibleForIdFill(downgradeMatch)).toBe(false);

    // PSL Private Domain 越境 -> 不許可
    const pslCrossMatch = matchRecordUrl(
      "https://user-a.github.io/login",
      "https://user-b.github.io/login",
    );
    expect(pslCrossMatch).toBe("none");
    expect(isEligibleForIdFill(pslCrossMatch)).toBe(false);

    // 別ドメイン・フィッシング -> 不許可
    const phishingMatch = matchRecordUrl(
      "https://example.com.evil.test/login",
      "https://example.com",
    );
    expect(phishingMatch).toBe("none");
    expect(isEligibleForIdFill(phishingMatch)).toBe(false);

    // ポート違い -> 不許可
    const portDiffMatch = matchRecordUrl(
      "https://localhost:3000/login",
      "https://localhost:8080/login",
    );
    expect(portDiffMatch).toBe("none");
    expect(isEligibleForIdFill(portDiffMatch)).toBe(false);
  });
});
