import { EventEmitter } from "node:events";
import type http from "node:http";
import https from "node:https";
import { computeSortKey } from "@poohma/shared/utils/index-group";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { mockCryptoMaterials } from "./test-helpers";

const modules = import.meta.glob("../convex/**/*.ts");

// E2EE url-safety のモック
vi.mock("@poohma/shared/utils/url-safety", () => {
  return {
    validateUrlSafety: vi.fn().mockResolvedValue("93.184.216.34"),
    isPrivateIp: vi.fn().mockReturnValue(false),
  };
});

// node:http / node:https のモック
vi.mock("node:http", () => {
  return {
    default: {
      request: vi.fn(),
    },
  };
});
vi.mock("node:https", () => {
  return {
    default: {
      request: vi.fn(),
    },
  };
});

describe("2.2.1 閲覧権限（ownerType）の境界値テスト (Convex版)", () => {
  it("「自分のみ (user)」「家族と共有 (family)」の設定が、DBクエリレベルで正しくフィルタリングされること", async () => {
    const t = convexTest(schema, modules);

    let family1Id!: Id<"families">;
    let userAId!: Id<"users">;

    // 1. 初期シードデータのインサート
    await t.run(async (ctx) => {
      // 家族1
      family1Id = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family 1",
        updatedAt: Date.now(),
      });

      // ユーザーA と ユーザーB (家族1所属)
      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId: family1Id,
        updatedAt: Date.now(),
      });

      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_b",
        email: "b@example.com",
        familyId: family1Id,
        updatedAt: Date.now(),
      });

      // ユーザーC (家族未所属)
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_c",
        email: "c@example.com",
        updatedAt: Date.now(),
      });

      // Aが個人レコードを作成
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId: family1Id,
        title: "Private Record A",
        sortKey: computeSortKey("Private Record A"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // Aが家族共有レコードを作成
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId: family1Id,
        ownerFamilyId: family1Id,
        title: "Shared Record A",
        sortKey: computeSortKey("Shared Record A"),
        ownerType: "family",
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    // ユーザーA自身のコンテキストでクエリ
    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });
    const resA = await userA.query(api.records.getRecords, {});
    expect(resA).toHaveLength(2);

    // ユーザーBのコンテキストでクエリ (family共有レコードのみ取得できること)
    const userB = t.withIdentity({ subject: "user_b", email: "b@example.com" });
    const resB = await userB.query(api.records.getRecords, {});
    expect(resB).toHaveLength(1);
    expect(resB[0]?.title).toBe("Shared Record A");

    // ユーザーCのコンテキストでクエリ (取得できないこと)
    const userC = t.withIdentity({ subject: "user_c", email: "c@example.com" });
    const resC = await userC.query(api.records.getRecords, {});
    expect(resC).toHaveLength(0);
  });
});

describe("2.2.2. OGP取得処理のフェイルセーフとタイムアウト (Convex版)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe("正常系", () => {
    it("正しい OGP メタタグを持つ HTML から、タイトル・画像・説明文を抽出できること", async () => {
      const mockHtml = `
        <html>
          <head>
            <meta property="og:title" content="テストサービスタイトル" />
            <meta property="og:image" content="https://example.com/ogp.png" />
            <meta property="og:description" content="テストサービスの詳細説明文です。" />
          </head>
        </html>
      `;

      vi.mocked(https.request).mockImplementation(
        (_options: unknown, callback: unknown) => {
          const mockReq = Object.assign(new EventEmitter(), {
            end: () => {
              process.nextTick(() => {
                const mockRes = Object.assign(new EventEmitter(), {
                  statusCode: 200,
                  headers: {},
                }) as unknown as http.IncomingMessage;

                (callback as (res: http.IncomingMessage) => void)(mockRes);

                mockRes.emit("data", Buffer.from(mockHtml));
                mockRes.emit("end");
              });
            },
            destroy: vi.fn(),
          });
          return mockReq as unknown as http.ClientRequest;
        },
      );

      const t = convexTest(schema, modules);
      const user = t.withIdentity({
        subject: "user_ogp",
        email: "ogp@example.com",
      });
      const res = await user.action(api.actions.getOgpInfo, {
        url: "https://example.com",
      });

      expect(res.title).toBe("テストサービスタイトル");
      expect(res.image).toBe("https://example.com/ogp.png");
      expect(res.description).toBe("テストサービスの詳細説明文です。");
    }, 60000);
  });
});

describe("2.2.3 CSVインポートのバリデーションと境界値 (Convex版)", () => {
  it("正常なデータ行と不正なデータ行が混在する場合、部分インポートが行われ失敗詳細が返ること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "CSV Test Family",
        updatedAt: Date.now(),
      });

      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "csv_user",
        email: "csv@example.com",
        familyId,
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "csv_user",
      email: "csv@example.com",
    });

    // 正常2件 + タイトル空の不正1件
    const rows = [
      {
        title: "Netflix",
        url: "https://netflix.com",
        ownerType: "user" as const,
        credentials: [],
        tags: [],
      },
      {
        title: "",
        url: "https://invalid.com",
        ownerType: "user" as const,
        credentials: [],
        tags: [],
      }, // タイトル空 → 失敗
      {
        title: "Amazon Prime",
        url: "https://amazon.co.jp",
        ownerType: "family" as const,
        adminEmails: ["csv@example.com"],
        credentials: [],
        tags: [],
      },
    ];

    const result = await user.mutation(api.records.importRecords, {
      records: rows,
    });

    expect(result.successes).toBe(2);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.row).toBe(2);
    expect(result.failures[0]?.reason).toContain("タイトル");

    // DBに2件登録されていること
    await t.run(async (ctx) => {
      const records = await ctx.db
        .query("serviceRecords")
        .withIndex("by_userId", (q) => q.eq("userId", "csv_user"))
        .collect();
      expect(records).toHaveLength(2);
      const titles = records.map((r) => r.title).sort();
      expect(titles).toEqual(["Amazon Prime", "Netflix"]);
    });
  });

  it("501件のデータを渡した場合、500件上限エラーがスローされること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Limit Test Family",
        updatedAt: Date.now(),
      });

      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "limit_user",
        email: "limit@example.com",
        familyId,
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "limit_user",
      email: "limit@example.com",
    });

    const rows = Array.from({ length: 501 }, (_, i) => ({
      title: `Record ${i + 1}`,
      ownerType: "user" as const,
      credentials: [],
      tags: [],
    }));

    await expect(
      user.mutation(api.records.importRecords, { records: rows }),
    ).rejects.toThrow("最大500行");
  });

  it("家族未所属のユーザーが実行した場合、エラーがスローされること", async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "no_family_user",
        email: "nofamily@example.com",
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "no_family_user",
      email: "nofamily@example.com",
    });

    const rows = [
      {
        title: "Test",
        ownerType: "user" as const,
        credentials: [],
        tags: [],
      },
    ];

    await expect(
      user.mutation(api.records.importRecords, { records: rows }),
    ).rejects.toThrow("User does not belong to a family");
  });

  it("タグ数が上限（20個）を超える行はインポートに失敗し、詳細が返ること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Tag Limit Test Family",
        updatedAt: Date.now(),
      });

      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "tag_limit_user",
        email: "taglimit@example.com",
        familyId,
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "tag_limit_user",
      email: "taglimit@example.com",
    });

    const rows = [
      {
        title: "20 Tags Record",
        ownerType: "user" as const,
        credentials: [],
        tags: Array.from({ length: 20 }, (_, i) => `tag${i}`),
      },
      {
        title: "21 Tags Record",
        ownerType: "user" as const,
        credentials: [],
        tags: Array.from({ length: 21 }, (_, i) => `tag${i}`),
      },
    ];

    const result = await user.mutation(api.records.importRecords, {
      records: rows,
    });

    expect(result.successes).toBe(1);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.row).toBe(2);
    expect(result.failures[0]?.reason).toContain("20個まで");
  });
});

describe("Drive型ACLモデルのCRUDと共有機能テスト", () => {
  it("getOwnedRecords は自分が所有する個人レコードと自分が管理者である共有レコードを返し、adminEmailsを付与すること", async () => {
    const t = convexTest(schema, modules);
    let family1Id!: Id<"families">;
    let userAId!: Id<"users">;
    let userBId!: Id<"users">;

    await t.run(async (ctx) => {
      family1Id = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family 1",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId: family1Id,
        updatedAt: Date.now(),
      });

      userBId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_b",
        email: "b@example.com",
        familyId: family1Id,
        updatedAt: Date.now(),
      });

      // User A personal record
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId: family1Id,
        title: "A's Private",
        sortKey: computeSortKey("A's Private"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // User B shared record where only B is admin
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_b",
        accountId: userBId,
        revision: 0,
        updatedByAccountId: userBId,
        familyId: family1Id,
        ownerFamilyId: family1Id,
        title: "B's Shared",
        sortKey: computeSortKey("B's Shared"),
        ownerType: "family",
        admins: [userBId],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });

    // getRecords returns both
    const allRecords = await userA.query(api.records.getRecords, {});
    expect(allRecords).toHaveLength(2);

    // getOwnedRecords returns only records manageable by A (A's Private)
    const ownedRecords = await userA.query(api.records.getOwnedRecords, {});
    expect(ownedRecords).toHaveLength(1);
    expect(ownedRecords[0]?.title).toBe("A's Private");
    expect(ownedRecords[0]?.adminEmails).toBeDefined();
  });

  it("ワンタップ共有 (shareRecord) とワンタップ解除 (unshareRecord) が正しく動作すること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let recordId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Test Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "viewer",
        userId: "user_b",
        email: "b@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      recordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        title: "Record To Share",
        sortKey: computeSortKey("Record To Share"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });
    const userB = t.withIdentity({ subject: "user_b", email: "b@example.com" });

    // 共有前: B は閲覧不可
    await expect(
      userB.query(api.records.getRecordDetail, { id: recordId }),
    ).rejects.toThrow("Access denied");

    // A がワンタップ共有
    await userA.mutation(api.records.shareRecord, { id: recordId });

    // 共有後: B も閲覧可能
    const sharedDetail = await userB.query(api.records.getRecordDetail, {
      id: recordId,
    });
    expect(sharedDetail.title).toBe("Record To Share");

    // B は管理者ではないため unshare 不可
    await expect(
      userB.mutation(api.records.unshareRecord, { id: recordId }),
    ).rejects.toThrow("Access denied");

    // A は管理者なので unshare 可能
    await userA.mutation(api.records.unshareRecord, { id: recordId });

    // 解除後: B は再度閲覧不可
    await expect(
      userB.query(api.records.getRecordDetail, { id: recordId }),
    ).rejects.toThrow("Access denied");
  });

  it("管理者追加 (addRecordAdmin) と管理者解除 (removeRecordAdmin) が正しく動作すること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let userBId!: Id<"users">;
    let sharedRecordId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Test Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      userBId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "viewer",
        userId: "user_b",
        email: "b@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      sharedRecordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerFamilyId: familyId,
        title: "Shared Record",
        sortKey: computeSortKey("Shared Record"),
        ownerType: "family",
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });
    const userB = t.withIdentity({ subject: "user_b", email: "b@example.com" });

    // A が B を管理者に昇格
    await userA.mutation(api.records.addRecordAdmin, {
      id: sharedRecordId,
      targetAccountId: userBId,
    });

    // B を管理者から解除
    await userA.mutation(api.records.removeRecordAdmin, {
      id: sharedRecordId,
      targetAccountId: userBId,
    });

    // B は解除されたので削除不可（Access denied）
    await expect(
      userB.mutation(api.records.deleteRecord, { id: sharedRecordId }),
    ).rejects.toThrow("Access denied");

    // A は管理者のままなので削除可能
    await expect(
      userA.mutation(api.records.deleteRecord, { id: sharedRecordId }),
    ).resolves.not.toThrow();
  });

  it("一括共有 (bulkShareRecords) と一括解除 (bulkUnshareRecords) が正しく動作すること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let r1Id!: Id<"serviceRecords">;
    let r2Id!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Test Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      r1Id = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        title: "R1",
        sortKey: computeSortKey("R1"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      r2Id = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        title: "R2",
        sortKey: computeSortKey("R2"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });

    // 一括共有
    const shareRes = await userA.mutation(api.records.bulkShareRecords, {
      ids: [r1Id, r2Id],
    });
    expect(shareRes.sharedCount).toBe(2);

    await t.run(async (ctx) => {
      const r1 = await ctx.db.get(r1Id);
      expect(r1?.ownerType).toBe("family");

      const r2 = await ctx.db.get(r2Id);
      expect(r2?.ownerType).toBe("family");
    });

    const detail1 = await userA.query(api.records.getRecordDetail, {
      id: r1Id,
    });
    expect(detail1.adminUsers?.some((u) => u._id === userAId)).toBe(true);

    // 一括解除
    const unshareRes = await userA.mutation(api.records.bulkUnshareRecords, {
      ids: [r1Id, r2Id],
    });
    expect(unshareRes.unsharedCount).toBe(2);

    await t.run(async (ctx) => {
      const r1 = await ctx.db.get(r1Id);
      expect(r1?.ownerType).toBe("user");
      expect(r1?.admins).toEqual([]);

      const r2 = await ctx.db.get(r2Id);
      expect(r2?.ownerType).toBe("user");
      expect(r2?.admins).toEqual([]);
    });
  });

  it("updateRecord で titleReading を指定しない更新を行った場合、既存の titleReading が保持されること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let recordId!: Id<"serviceRecords">;
    let userAId!: Id<"users">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Test Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      recordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        title: "Amazon",
        titleReading: "あまぞん",
        sortKey: computeSortKey("Amazon", "あまぞん"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });

    // titleReading を含めずに更新を実行
    await userA.mutation(api.records.updateRecord, {
      id: recordId,
      revision: 0,
      data: {
        title: "Amazon Renewed",
        ownerType: "user",
        credentials: [],
        tags: [],
      },
    });

    await t.run(async (ctx) => {
      const updated = await ctx.db.get(recordId);
      expect(updated?.title).toBe("Amazon Renewed");
      expect(updated?.titleReading).toBe("あまぞん");
    });
  });
});

describe("レコード削除・一括操作の認可検証 (deleteRecord / deleteRecords)", () => {
  it("他人の個人レコードを deleteRecord で削除しようとした場合、例外がスローされること", async () => {
    const t = convexTest(schema, modules);

    let recordAId!: Id<"serviceRecords">;
    let userAId!: Id<"users">;

    await t.run(async (ctx) => {
      const familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Test Family",
        updatedAt: Date.now(),
      });
      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_b",
        email: "b@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      recordAId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        title: "User A Record",
        sortKey: computeSortKey("User A Record"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userB = t.withIdentity({
      subject: "user_b",
      email: "b@example.com",
    });

    await expect(
      userB.mutation(api.records.deleteRecord, { id: recordAId }),
    ).rejects.toThrow("Access denied");
  });

  it("他人が所有する個人レコードを含むdeleteRecordsはアクセス拒否され、何も削除されないこと", async () => {
    const t = convexTest(schema, modules);
    let family1Id!: Id<"families">;
    let ownRecordId!: Id<"serviceRecords">;
    let othersPrivateId!: Id<"serviceRecords">;
    await t.run(async (ctx) => {
      family1Id = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family 1",
        updatedAt: Date.now(),
      });
      const userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_bulk_a",
        email: "bulka@example.com",
        familyId: family1Id,
        updatedAt: Date.now(),
      });
      const userBId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_bulk_b",
        email: "bulkb@example.com",
        familyId: family1Id,
        updatedAt: Date.now(),
      });
      ownRecordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_bulk_b",
        accountId: userBId,
        revision: 0,
        updatedByAccountId: userBId,
        familyId: family1Id,
        title: "Bの自分のレコード",
        sortKey: computeSortKey("Bの自分のレコード"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
      othersPrivateId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_bulk_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId: family1Id,
        title: "Aの個人レコード",
        sortKey: computeSortKey("Aの個人レコード"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });
    const userB = t.withIdentity({
      subject: "user_bulk_b",
      email: "bulkb@example.com",
    });

    await expect(
      userB.mutation(api.records.deleteRecords, {
        ids: [ownRecordId, othersPrivateId],
      }),
    ).rejects.toThrow("Access denied");

    await t.run(async (ctx) => {
      expect(await ctx.db.get(ownRecordId)).not.toBeNull();
      expect(await ctx.db.get(othersPrivateId)).not.toBeNull();
    });
  });

  it("共有レコードの非管理者メンバーによるdeleteRecordsは拒否され、管理者は削除できること", async () => {
    const t = convexTest(schema, modules);
    let sharedRecordId!: Id<"serviceRecords">;
    await t.run(async (ctx) => {
      const familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family Shared",
        updatedAt: Date.now(),
      });
      const userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_bulk_owner",
        email: "bulkowner@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "viewer",
        userId: "user_bulk_member",
        email: "bulkmember@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      sharedRecordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_bulk_owner",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerFamilyId: familyId,
        title: "共有レコード",
        sortKey: computeSortKey("共有レコード"),
        ownerType: "family",
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });
    const userMember = t.withIdentity({
      subject: "user_bulk_member",
      email: "bulkmember@example.com",
    });

    await expect(
      userMember.mutation(api.records.deleteRecords, {
        ids: [sharedRecordId],
      }),
    ).rejects.toThrow("Access denied");

    const userOwner = t.withIdentity({
      subject: "user_bulk_owner",
      email: "bulkowner@example.com",
    });

    await userOwner.mutation(api.records.deleteRecords, {
      ids: [sharedRecordId],
    });

    await t.run(async (ctx) => {
      expect(await ctx.db.get(sharedRecordId)).toBeNull();
    });
  });

  it("移行互換ヘルパー（getEffectiveOwnerType等）および家族境界チェックが機能すること", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const family1Id = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family 1",
        updatedAt: Date.now(),
      });
      const family2Id = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family 2",
        updatedAt: Date.now(),
      });
      const user1Id = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "u1",
        email: "u1@example.com",
        familyId: family1Id,
        updatedAt: Date.now(),
      });
      const user2Id = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "u2",
        email: "u2@example.com",
        familyId: family2Id,
        updatedAt: Date.now(),
      });

      const user1 = await ctx.db.get(user1Id);
      const user2 = await ctx.db.get(user2Id);

      const sharedRecordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "u1",
        accountId: user1Id,
        revision: 0,
        updatedByAccountId: user1Id,
        familyId: family1Id,
        title: "Shared Record",
        sortKey: computeSortKey("Shared Record"),
        ownerType: "family",
        ownerFamilyId: family1Id,
        admins: [user1Id],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
      const sharedRecord = await ctx.db.get(sharedRecordId);

      const privateRecordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "u1",
        accountId: user1Id,
        revision: 0,
        updatedByAccountId: user1Id,
        familyId: family1Id,
        title: "Private Record",
        sortKey: computeSortKey("Private Record"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
      const privateRecord = await ctx.db.get(privateRecordId);

      if (!user1 || !user2 || !sharedRecord || !privateRecord) {
        throw new Error("Fixture not found");
      }

      const {
        requireContentAccess,
        requireAdminAccess,
        getEffectiveOwnerType,
        getEffectiveOwnerFamilyId,
        getEffectiveAdmins,
      } = await import("../convex/rls");

      expect(getEffectiveOwnerType(sharedRecord)).toBe("family");
      expect(getEffectiveOwnerFamilyId(sharedRecord)).toBe(family1Id);
      expect(getEffectiveAdmins(sharedRecord)).toEqual([user1Id]);

      expect(getEffectiveOwnerType(privateRecord)).toBe("user");
      expect(getEffectiveOwnerFamilyId(privateRecord)).toBeUndefined();
      expect(getEffectiveAdmins(privateRecord)).toEqual([]);

      expect(() => requireContentAccess(user1, sharedRecord)).not.toThrow();
      expect(() => requireAdminAccess(user1, sharedRecord)).not.toThrow();

      expect(() => requireContentAccess(user2, sharedRecord)).toThrow(
        "Access denied",
      );
      expect(() => requireAdminAccess(user2, sharedRecord)).toThrow(
        "Access denied",
      );
    });
  });

  it("createCredential: 途中のクレデンシャル削除後もorderが重複せず既存の最大値+1で採番されること", async () => {
    const t = convexTest(schema, modules);
    let recordId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      const familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Order Test Family",
        updatedAt: Date.now(),
      });
      const accountId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_order",
        email: "order@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      recordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_order",
        accountId,
        familyId,
        ownerType: "user",
        admins: [],
        sortKey: computeSortKey("Order Test Record"),
        revision: 0,
        updatedByAccountId: accountId,
        title: "Order Test Record",
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "user_order",
      email: "order@example.com",
    });

    // 2件追加 (order: 0, 1)
    const cred0Id = await user.mutation(api.records.createCredential, {
      recordId,
      label: "Cred 0",
    });
    const cred1Id = await user.mutation(api.records.createCredential, {
      recordId,
      label: "Cred 1",
    });

    // 最初の1件（order: 0）を削除（残るは order: 1 のみ、件数1）
    await user.mutation(api.records.deleteCredential, { id: cred0Id });

    // 新たに1件追加（件数ベースだと 1 になり重複するが、max+1 なら 2 になる）
    const cred2Id = await user.mutation(api.records.createCredential, {
      recordId,
      label: "Cred 2",
    });

    await t.run(async (ctx) => {
      const cred1 = await ctx.db.get(cred1Id);
      const cred2 = await ctx.db.get(cred2Id);
      expect(cred1?.order).toBe(1);
      expect(cred2?.order).toBe(2);
    });
  });
});

describe("2.2.8 CSVエクスポート（fetchRecordsForExport）の権限・整合性検証", () => {
  it("未認証時に Unauthenticated エラーをスローすること", async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.mutation(api.records.fetchRecordsForExport, {}),
    ).rejects.toThrow("Unauthenticated");
  });

  it("自身の所有レコード（個人・自身が管理者の家族レコード）のみ取得され、クレデンシャルと管理者メールが付与されること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let userBId!: Id<"users">;
    let personalRecAId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Export Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_export_a",
        email: "export_a@example.com",
        displayName: "エクスポートA",
        familyId,
        updatedAt: Date.now(),
      });

      userBId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_export_b",
        email: "export_b@example.com",
        displayName: "エクスポートB",
        familyId,
        updatedAt: Date.now(),
      });

      // Aの個人レコード
      personalRecAId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        title: "A Personal Record",
        sortKey: computeSortKey("A Personal Record"),
        userId: "user_export_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // Aが管理者の家族共有レコード
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        title: "Shared Admin A Record",
        sortKey: computeSortKey("Shared Admin A Record"),
        userId: "user_export_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerType: "family",
        ownerFamilyId: familyId,
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // Bが管理者の家族共有レコード（Aは管理者ではない）
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        title: "Shared Admin B Record",
        sortKey: computeSortKey("Shared Admin B Record"),
        userId: "user_export_b",
        accountId: userBId,
        revision: 0,
        updatedByAccountId: userBId,
        familyId,
        ownerType: "family",
        ownerFamilyId: familyId,
        admins: [userBId],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // Bの個人レコード
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        title: "B Personal Record",
        sortKey: computeSortKey("B Personal Record"),
        userId: "user_export_b",
        accountId: userBId,
        revision: 0,
        updatedByAccountId: userBId,
        familyId,
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // Aの個人レコードにクレデンシャルを追加
      await ctx.db.insert("credentials", {
        recordId: personalRecAId,
        stableId: crypto.randomUUID(),
        label: "Main Login",
        loginId: "a_login_id",
        passwordHint: "hint_text",
        passwordHintIv: "iv_text",
        order: 0,
        updatedAt: Date.now(),
      });
    });

    const userAClient = t.withIdentity({
      subject: "user_export_a",
      email: "export_a@example.com",
    });

    // ユーザーAでエクスポート実行
    const results = await userAClient.mutation(
      api.records.fetchRecordsForExport,
      {
        accountId: userAId,
        deviceName: "Test Device",
        browser: "Chrome",
        os: "Windows",
      },
    );

    // Aの個人レコードおよび家族共有レコード全件の3件が取得され、Bの個人レコードは除外されること
    expect(results).toHaveLength(3);
    const titles = results.map((r) => r.title);
    expect(titles).toContain("A Personal Record");
    expect(titles).toContain("Shared Admin A Record");
    expect(titles).toContain("Shared Admin B Record");
    expect(titles).not.toContain("B Personal Record");

    // クレデンシャルと管理者メールの検証
    const personalRec = results.find((r) => r.title === "A Personal Record");
    expect(personalRec?.credentials).toHaveLength(1);
    expect(personalRec?.credentials[0]?.loginId).toBe("a_login_id");

    const sharedRecA = results.find((r) => r.title === "Shared Admin A Record");
    expect(sharedRecA?.adminEmails).toEqual(["export_a@example.com"]);

    const sharedRecB = results.find((r) => r.title === "Shared Admin B Record");
    expect(sharedRecB?.adminEmails).toEqual(["export_b@example.com"]);
  });

  it("一般メンバー（viewer）でも閲覧可能な家族共有レコードと自身の個人レコードのみが取得されること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let userCId!: Id<"users">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Viewer Export Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_admin_a",
        email: "admin_a@example.com",
        displayName: "管理者A",
        familyId,
        updatedAt: Date.now(),
      });

      userCId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "viewer",
        userId: "user_viewer_c",
        email: "viewer_c@example.com",
        displayName: "一般メンバーC",
        familyId,
        updatedAt: Date.now(),
      });

      // Aの個人レコード
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        title: "A Personal Secret",
        sortKey: computeSortKey("A Personal Secret"),
        userId: "user_admin_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // Cの個人レコード
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        title: "C Personal Record",
        sortKey: computeSortKey("C Personal Record"),
        userId: "user_viewer_c",
        accountId: userCId,
        revision: 0,
        updatedByAccountId: userCId,
        familyId,
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });

      // 家族共有レコード
      await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        title: "Family Shared WiFi",
        sortKey: computeSortKey("Family Shared WiFi"),
        userId: "user_admin_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerType: "family",
        ownerFamilyId: familyId,
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userCClient = t.withIdentity({
      subject: "user_viewer_c",
      email: "viewer_c@example.com",
    });

    const results = await userCClient.mutation(
      api.records.fetchRecordsForExport,
      {
        accountId: userCId,
      },
    );

    // Cの個人レコードと家族共有レコードの2件のみ取得され、Aの個人レコードは除外されること
    expect(results).toHaveLength(2);
    const titles = results.map((r) => r.title);
    expect(titles).toContain("C Personal Record");
    expect(titles).toContain("Family Shared WiFi");
    expect(titles).not.toContain("A Personal Secret");
  });

  it("他人の accountId を指定した場合は Unauthorized で拒否されること", async () => {
    const t = convexTest(schema, modules);

    let userBId!: Id<"users">;

    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_legit_a",
        email: "legit_a@example.com",
        updatedAt: Date.now(),
      });

      userBId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_victim_b",
        email: "victim_b@example.com",
        updatedAt: Date.now(),
      });
    });

    const userAClient = t.withIdentity({
      subject: "user_legit_a",
      email: "legit_a@example.com",
    });

    // ユーザーAがユーザーBの accountId を指定してエクスポートを試みる
    await expect(
      userAClient.mutation(api.records.fetchRecordsForExport, {
        accountId: userBId,
      }),
    ).rejects.toThrow("Unauthorized");
  });
});

describe("同時編集検知と楽観的ロック競合防止（FR-REC-15）", () => {
  it("編集セッションの開始・ハートビート・終了・アクティブ編集者一覧が正しく動作すること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let userBId!: Id<"users">;
    let recordId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family Concurrency",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        displayName: "ユーザーA",
        familyId,
        updatedAt: Date.now(),
      });

      userBId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_b",
        email: "b@example.com",
        displayName: "ユーザーB",
        familyId,
        updatedAt: Date.now(),
      });

      recordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerFamilyId: familyId,
        title: "Concurrent Record",
        sortKey: computeSortKey("Concurrent Record"),
        ownerType: "family",
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: 1000,
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });
    const userB = t.withIdentity({ subject: "user_b", email: "b@example.com" });

    // 初期状態では編集者なし
    let editors = await userA.query(api.records.getActiveEditors, { recordId });
    expect(editors).toHaveLength(0);

    // 1. ユーザーAが編集セッションを開始
    await userA.mutation(api.records.startEditingSession, { recordId });

    editors = await userB.query(api.records.getActiveEditors, { recordId });
    expect(editors).toHaveLength(1);
    expect(editors[0]?.accountId).toBe(userAId);
    expect(editors[0]?.displayName).toBe("ユーザーA");
    expect(editors[0]?.email).toBe("a@example.com");
    expect(editors[0]?.isCurrentAccount).toBe(false); // Bから見た場合

    const sessionUpdatedAtA = editors[0]?.updatedAt || 0;

    // 2. ユーザーBも編集セッションを開始（複数人の同時編集）
    await userB.mutation(api.records.startEditingSession, { recordId });

    editors = await userA.query(api.records.getActiveEditors, { recordId });
    expect(editors).toHaveLength(2);
    const editorIds = editors.map((e) => e.accountId);
    expect(editorIds).toContain(userAId);
    expect(editorIds).toContain(userBId);

    // 3. ハートビートで更新日時が更新されること
    const heartbeatAt = sessionUpdatedAtA + 1;
    const dateNowSpy = vi.spyOn(Date, "now").mockReturnValue(heartbeatAt);
    await userA.mutation(api.records.heartbeatEditingSession, { recordId });
    dateNowSpy.mockRestore();
    const editorsAfterHeartbeat = await userA.query(
      api.records.getActiveEditors,
      { recordId },
    );
    const updatedSessionA = editorsAfterHeartbeat.find(
      (e) => e.accountId === userAId,
    );
    expect(updatedSessionA?.updatedAt).toBeGreaterThan(sessionUpdatedAtA);

    // 4. ユーザーAが編集を終了
    await userA.mutation(api.records.endEditingSession, { recordId });
    editors = await userB.query(api.records.getActiveEditors, { recordId });
    expect(editors).toHaveLength(1);
    expect(editors[0]?.accountId).toBe(userBId);
  });

  it("TTL（5分）を超過したセッションが getActiveEditors から自動除外されること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let recordId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family TTL",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      recordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerFamilyId: familyId,
        title: "TTL Record",
        sortKey: computeSortKey("TTL Record"),
        ownerType: "family",
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: 1000,
      });

      // 6分前の期限切れセッションを手動挿入
      await ctx.db.insert("recordEditingSessions", {
        recordId,
        accountId: userAId,
        updatedAt: Date.now() - 6 * 60 * 1000,
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });

    // 期限切れセッションは取得されないこと
    const editors = await userA.query(api.records.getActiveEditors, {
      recordId,
    });
    expect(editors).toHaveLength(0);

    // ハートビートで復活（現在時刻に更新）
    await userA.mutation(api.records.heartbeatEditingSession, { recordId });
    const activeEditors = await userA.query(api.records.getActiveEditors, {
      recordId,
    });
    expect(activeEditors).toHaveLength(1);
    expect(activeEditors[0]?.accountId).toBe(userAId);
  });

  it("cleanupExpiredEditingSessionsInternal が期限切れセッションだけを削除すること", async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();

    await t.run(async (ctx) => {
      const familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Cleanup Family",
        updatedAt: now,
      });
      const accountId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "cleanup_user",
        email: "cleanup@example.com",
        familyId,
        updatedAt: now,
      });
      const recordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "cleanup_user",
        accountId,
        revision: 0,
        updatedByAccountId: accountId,
        familyId,
        title: "Cleanup Record",
        sortKey: computeSortKey("Cleanup Record"),
        ownerType: "user",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: now,
      });

      await ctx.db.insert("recordEditingSessions", {
        recordId,
        accountId,
        updatedAt: now - 5 * 60 * 1000 - 1000,
      });
      await ctx.db.insert("recordEditingSessions", {
        recordId,
        accountId,
        updatedAt: now - 4 * 60 * 1000,
      });
    });

    const result = await t.mutation(
      internal.records.cleanupExpiredEditingSessionsInternal,
      {},
    );

    expect(result).toEqual({ deletedCount: 1 });
    const sessions = await t.run((ctx) =>
      ctx.db.query("recordEditingSessions").collect(),
    );
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.updatedAt).toBe(now - 4 * 60 * 1000);
  });

  it("updateRecord で古い revision を渡した場合に CONFLICT エラーで更新が拒否され、一致時は成功してセッションが消去されること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let recordId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Family Conflict",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        displayName: "ユーザーA",
        familyId,
        updatedAt: Date.now(),
      });

      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_b",
        email: "b@example.com",
        displayName: "ユーザーB",
        familyId,
        updatedAt: Date.now(),
      });

      recordId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerFamilyId: familyId,
        title: "Original Title",
        sortKey: computeSortKey("Original Title"),
        ownerType: "family",
        admins: [userAId],
        tags: [],
        isArchived: false,
        updatedAt: 5000,
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });
    const userB = t.withIdentity({ subject: "user_b", email: "b@example.com" });

    // ユーザーAがセッション開始して保存
    await userA.mutation(api.records.startEditingSession, { recordId });
    let editors = await userA.query(api.records.getActiveEditors, { recordId });
    expect(editors).toHaveLength(1);

    // ユーザーAが revision: 0 で正常更新
    const firstUpdateDateNowSpy = vi.spyOn(Date, "now").mockReturnValue(6000);
    await userA.mutation(api.records.updateRecord, {
      id: recordId,
      revision: 0,
      data: {
        title: "Title updated by A",
        tags: [],
        credentials: [],
      },
    });
    firstUpdateDateNowSpy.mockRestore();

    // Aの保存完了に伴い、編集セッションが自動削除されること
    editors = await userA.query(api.records.getActiveEditors, { recordId });
    expect(editors).toHaveLength(0);

    // DBの updatedAt が進んでいることを確認
    const recordAfterA = await t.run((ctx) => ctx.db.get(recordId));
    expect(recordAfterA?.title).toBe("Title updated by A");
    const newUpdatedAt = recordAfterA?.updatedAt;
    expect(newUpdatedAt).toBeGreaterThan(5000);
    expect(recordAfterA?.revision).toBe(1);

    // ユーザーBが以前の古い revision: 0 を渡して更新を試みると競合拒否されること
    await expect(
      userB.mutation(api.records.updateRecord, {
        id: recordId,
        revision: 0,
        data: {
          title: "Title updated by B (conflicted)",
          tags: [],
          credentials: [],
        },
      }),
    ).rejects.toThrow("CONFLICT");

    // レコードはBの変更で上書きされていないこと
    const recordAfterConflict = await t.run((ctx) => ctx.db.get(recordId));
    expect(recordAfterConflict?.title).toBe("Title updated by A");

    // 通常更新で revision を省略した場合は拒否されること
    await expect(
      userB.mutation(api.records.updateRecord, {
        id: recordId,
        data: {
          title: "Title updated without revision",
          tags: [],
          credentials: [],
        },
      }),
    ).rejects.toThrow("REVISION_REQUIRED");

    // force: true を指定した場合は、revision を省略しても上書きできること
    await userB.mutation(api.records.updateRecord, {
      id: recordId,
      force: true,
      data: {
        title: "Title force updated by B",
        tags: [],
        credentials: [],
      },
    });

    const recordAfterForce = await t.run((ctx) => ctx.db.get(recordId));
    expect(recordAfterForce?.title).toBe("Title force updated by B");
    expect(recordAfterForce?.revision).toBe(2);
    expect(recordAfterForce?.updatedAt).toBeGreaterThanOrEqual(
      newUpdatedAt ?? 0,
    );
  });

  it("getRecords が暗号化フィールドを除外した軽量クレデンシャルを返し、64件超のチャンク境界を跨いでも正しく全件取得できること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let userAId!: Id<"users">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Chunk Test Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_chunk_a",
        email: "chunk_a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      // チャンクサイズ（64件）を超える 70 件のレコードと各クレデンシャルを一括投入
      for (let i = 0; i < 70; i++) {
        const recId = await ctx.db.insert("serviceRecords", {
          stableId: crypto.randomUUID(),
          userId: "user_chunk_a",
          accountId: userAId,
          revision: 0,
          updatedByAccountId: userAId,
          familyId,
          title: `Service ${i.toString().padStart(3, "0")}`,
          sortKey: `01_service_${i.toString().padStart(3, "0")}`,
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [userAId],
          tags: ["chunk-test"],
          isArchived: false,
          updatedAt: Date.now() + i,
        });

        await ctx.db.insert("credentials", {
          recordId: recId,
          stableId: crypto.randomUUID(),
          label: `Label ${i}`,
          loginId: `user${i}@example.com`,
          passwordHint: `secret-hint-${i}`,
          passwordHintIv: `iv-${i}`,
          passwordHintDekEncrypted: `dek-${i}`,
          passwordHintDekIv: `dek-iv-${i}`,
          order: 0,
          updatedAt: Date.now() + i,
        });
      }
    });

    const userA = t.withIdentity({
      subject: "user_chunk_a",
      email: "chunk_a@example.com",
    });

    const records = await userA.query(api.records.getRecords, {
      tag: "chunk-test",
    });

    // 64 件チャンクを跨いで全 70 件が漏れなく取得できていること
    expect(records).toHaveLength(70);

    // 各レコードの credentials を検証
    for (const record of records) {
      expect(record.credentials).toHaveLength(1);
      const cred = record.credentials[0];
      if (!cred) throw new Error("Credential not found");

      // 一覧表示・検索用のフィールドが存在すること
      expect(cred._id).toBeDefined();
      expect(cred.label).toBeDefined();
      expect(cred.loginId).toBeDefined();

      // 暗号化フィールド（passwordHint*）が除外されていること
      expect((cred as Record<string, unknown>).passwordHint).toBeUndefined();
      expect((cred as Record<string, unknown>).passwordHintIv).toBeUndefined();
      expect(
        (cred as Record<string, unknown>).passwordHintDekEncrypted,
      ).toBeUndefined();
      expect(
        (cred as Record<string, unknown>).passwordHintDekIv,
      ).toBeUndefined();
    }
  });

  it("getRecords が limit 引数を尊重し、指定された件数に制限して返却すること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let userAId!: Id<"users">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Limit Test Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_limit_a",
        email: "limit_a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      for (let i = 0; i < 5; i++) {
        const recordId = await ctx.db.insert("serviceRecords", {
          stableId: crypto.randomUUID(),
          userId: "user_limit_a",
          accountId: userAId,
          revision: 0,
          updatedByAccountId: userAId,
          familyId,
          title: `Limit Service ${i}`,
          sortKey: `01_service_${i}`,
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [userAId],
          tags: ["limit-test"],
          isArchived: false,
          updatedAt: Date.now() + i,
        });

        await ctx.db.insert("credentials", {
          recordId,
          stableId: crypto.randomUUID(),
          label: `Limit Credential ${i}`,
          updatedAt: Date.now() + i,
        });
      }
    });

    const userA = t.withIdentity({
      subject: "user_limit_a",
      email: "limit_a@example.com",
    });

    const records = await userA.query(api.records.getRecords, {
      tag: "limit-test",
      sort: "date-desc",
      limit: 2,
    });

    expect(records).toHaveLength(2);
    expect(records.map((record) => record.title)).toEqual([
      "Limit Service 4",
      "Limit Service 3",
    ]);
    expect(records.map((record) => record.credentials[0]?.label)).toEqual([
      "Limit Credential 4",
      "Limit Credential 3",
    ]);
  });

  it("getRecordsPaginated が Convex ページネーションに準拠してページ分割と credentials 取得を実行できること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let userAId!: Id<"users">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Paginated Test Family",
        updatedAt: Date.now(),
      });

      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_paginated_a",
        email: "paginated_a@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      for (let i = 0; i < 5; i++) {
        const recId = await ctx.db.insert("serviceRecords", {
          stableId: crypto.randomUUID(),
          userId: "user_paginated_a",
          accountId: userAId,
          revision: 0,
          updatedByAccountId: userAId,
          familyId,
          title: `Paginated Service ${i}`,
          sortKey: `01_service_${i}`,
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [userAId],
          tags: ["paginated-test"],
          isArchived: false,
          updatedAt: Date.now() + i,
        });

        await ctx.db.insert("credentials", {
          recordId: recId,
          stableId: crypto.randomUUID(),
          label: `Cred ${i}`,
          loginId: `user${i}@example.com`,
          passwordHint: `hint-${i}`,
          order: 0,
          updatedAt: Date.now() + i,
        });
      }
    });

    const userA = t.withIdentity({
      subject: "user_paginated_a",
      email: "paginated_a@example.com",
    });

    // 1ページ目: 2件取得
    const page1 = await userA.query(api.records.getRecordsPaginated, {
      tag: "paginated-test",
      paginationOpts: {
        numItems: 2,
        cursor: null,
      },
    });

    expect(page1.page).toHaveLength(2);
    expect(page1.isDone).toBe(false);
    expect(page1.continueCursor).toBeDefined();
    expect(page1.page[0]?.credentials).toHaveLength(1);
    expect(page1.page[0]?.credentials[0]?.label).toBe("Cred 0");
    expect(
      (page1.page[0]?.credentials[0] as Record<string, unknown> | undefined)
        ?.passwordHint,
    ).toBeUndefined();

    // 2ページ目: 前回の continueCursor を渡して 2件取得
    const page2 = await userA.query(api.records.getRecordsPaginated, {
      tag: "paginated-test",
      paginationOpts: {
        numItems: 2,
        cursor: page1.continueCursor,
      },
    });

    expect(page2.page).toHaveLength(2);
    expect(page2.isDone).toBe(false);
    expect(page2.continueCursor).toBeDefined();

    // 3ページ目: 残り 1件取得
    const page3 = await userA.query(api.records.getRecordsPaginated, {
      tag: "paginated-test",
      paginationOpts: {
        numItems: 2,
        cursor: page2.continueCursor,
      },
    });

    expect(page3.page).toHaveLength(1);
    expect(page3.isDone).toBe(true);
  });

  it("bulkSetRecordAdmin: 共有レコードに対して閲覧者メンバーの管理者設定・解除が一括で動作すること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let userAId!: Id<"users">;
    let viewerId!: Id<"users">;
    let rec1Id!: Id<"serviceRecords">;
    let rec2Id!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Bulk Admin Family",
        updatedAt: Date.now(),
      });
      userAId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "user_a",
        email: "a@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      viewerId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "viewer",
        userId: "viewer_b",
        email: "b@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      rec1Id = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerFamilyId: familyId,
        title: "Shared 1",
        sortKey: computeSortKey("Shared 1"),
        ownerType: "family",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
      rec2Id = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "user_a",
        accountId: userAId,
        revision: 0,
        updatedByAccountId: userAId,
        familyId,
        ownerFamilyId: familyId,
        title: "Shared 2",
        sortKey: computeSortKey("Shared 2"),
        ownerType: "family",
        admins: [],
        tags: [],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const userA = t.withIdentity({ subject: "user_a", email: "a@example.com" });
    const viewerUser = t.withIdentity({
      subject: "viewer_b",
      email: "b@example.com",
    });

    // 一括で viewerId を管理者に追加
    const addRes = await userA.mutation(api.records.bulkSetRecordAdmin, {
      ids: [rec1Id, rec2Id],
      targetAccountId: viewerId,
      makeAdmin: true,
    });
    expect(addRes.count).toBe(2);

    await t.run(async (ctx) => {
      const r1 = await ctx.db.get(rec1Id);
      expect(r1?.admins).toContain(viewerId);
      const r2 = await ctx.db.get(rec2Id);
      expect(r2?.admins).toContain(viewerId);
    });

    // 個別管理者付与後は viewerUser が recordAdminMutation (例: addRecordAdmin) を実行できること
    await viewerUser.mutation(api.records.addRecordAdmin, {
      id: rec1Id,
      targetAccountId: viewerId,
    });

    // 一括で viewerId を管理者から解除
    const removeRes = await userA.mutation(api.records.bulkSetRecordAdmin, {
      ids: [rec1Id, rec2Id],
      targetAccountId: viewerId,
      makeAdmin: false,
    });
    expect(removeRes.count).toBe(2);

    await t.run(async (ctx) => {
      const r1 = await ctx.db.get(rec1Id);
      expect(r1?.admins).not.toContain(viewerId);
      const r2 = await ctx.db.get(rec2Id);
      expect(r2?.admins).not.toContain(viewerId);
    });

    // 管理者解除後は同じ操作が Access denied で拒否されること
    await expect(
      viewerUser.mutation(api.records.addRecordAdmin, {
        id: rec1Id,
        targetAccountId: viewerId,
      }),
    ).rejects.toThrow("Access denied");
  });
});

describe("2.2.14 CSV差分インポート・安定ID（stableId）検証", () => {
  it("getRecordsForDiffImport: 差分突合用に平文メタデータのみを取得し、暗号文は除外されること", async () => {
    const t = convexTest(schema, modules);
    const stableUUID = "11111111-2222-3333-4444-555555555555";

    await t.run(async (ctx) => {
      const familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Diff Family",
        updatedAt: Date.now(),
      });
      const userId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "diff_user",
        email: "diff@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      const recId = await ctx.db.insert("serviceRecords", {
        title: "Diff Target Service",
        url: "https://diff.example.com",
        memo: "Original Memo",
        userId: "diff_user",
        accountId: userId,
        revision: 0,
        updatedByAccountId: userId,
        familyId,
        sortKey: computeSortKey("Diff Target Service"),
        ownerType: "user",
        admins: [],
        stableId: stableUUID,
        tags: ["work"],
        isArchived: false,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("credentials", {
        recordId: recId,
        stableId: "cred-uuid-1",
        label: "Main",
        loginId: "admin@diff.com",
        passwordHint: "encrypted_secret",
        passwordHintIv: "iv_secret",
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "diff_user",
      email: "diff@example.com",
    });

    const records = await user.query(api.records.getRecordsForDiffImport, {});
    expect(records.length).toBe(1);
    const r = records[0];
    if (!r) throw new Error("Record not found");
    expect(r.stableId).toBe(stableUUID);
    expect(r.title).toBe("Diff Target Service");
    expect(r.url).toBe("https://diff.example.com");
    expect(r.memo).toBe("Original Memo");
    expect(r.credentials.length).toBe(1);
    expect(r.credentials[0]?.stableId).toBe("cred-uuid-1");
    expect(r.credentials[0]?.label).toBe("Main");
    expect(r.credentials[0]?.hasPasswordHint).toBe(true);

    // 暗号文・IVが返却されていないこと（patterns.md #15 最小権限原則）
    expect(
      (r.credentials[0] as Record<string, unknown>).passwordHint,
    ).toBeUndefined();
    expect(
      (r.credentials[0] as Record<string, unknown>).passwordHintIv,
    ).toBeUndefined();
    expect(r.canEdit).toBe(true);
  });

  it("getRecordsForDiffImport: 一般メンバー（viewer）から見た共有レコードの canEdit が正しく false になること", async () => {
    const t = convexTest(schema, modules);
    const stableUUID = "33333333-4444-5555-6666-777777777777";

    await t.run(async (ctx) => {
      const familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Diff Viewer Family",
        updatedAt: Date.now(),
      });
      const adminUserId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "diff_admin",
        email: "diff_admin@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "viewer",
        userId: "diff_viewer",
        email: "diff_viewer@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("serviceRecords", {
        title: "Family Shared Service",
        url: "https://diff-shared.example.com",
        userId: "diff_admin",
        accountId: adminUserId,
        revision: 0,
        updatedByAccountId: adminUserId,
        familyId,
        sortKey: computeSortKey("Family Shared Service"),
        ownerType: "family",
        ownerFamilyId: familyId,
        admins: [adminUserId],
        stableId: stableUUID,
        tags: ["shared"],
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const viewer = t.withIdentity({
      subject: "diff_viewer",
      email: "diff_viewer@example.com",
    });

    const records = await viewer.query(api.records.getRecordsForDiffImport, {});
    expect(records.length).toBe(1);
    const r = records[0];
    if (!r) throw new Error("Record not found");
    expect(r.stableId).toBe(stableUUID);
    expect(r.title).toBe("Family Shared Service");
    expect(r.canEdit).toBe(false);
  });

  it("applyImportDiff: 新規作成と差分更新が同一トランザクションで安全に反映されること", async () => {
    const t = convexTest(schema, modules);
    const existingStableId = "22222222-3333-4444-5555-666666666666";
    const existingCredStableId = "cred-existing-uuid-1";

    let familyId!: Id<"families">;
    let existingRecId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "ApplyDiff Family",
        updatedAt: Date.now(),
      });
      const userId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "apply_user",
        email: "apply@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      existingRecId = await ctx.db.insert("serviceRecords", {
        title: "Before Update Service",
        url: "https://before.com",
        memo: "Keep this memo",
        userId: "apply_user",
        accountId: userId,
        revision: 0,
        updatedByAccountId: userId,
        familyId,
        sortKey: computeSortKey("Before Update Service"),
        ownerType: "user",
        admins: [],
        stableId: existingStableId,
        tags: ["old-tag"],
        isArchived: false,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("credentials", {
        recordId: existingRecId,
        stableId: existingCredStableId,
        label: "Old Label",
        loginId: "old@example.com",
        passwordHint: "keep_this_hint",
        passwordHintIv: "keep_this_iv",
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "apply_user",
      email: "apply@example.com",
    });

    // 1件新規(CREATE) + 1件更新(UPDATE)
    const result = await user.mutation(api.records.applyImportDiff, {
      creates: [
        {
          title: "New Created Service",
          url: "https://new.com",
          memo: "New memo",
          tags: ["new-tag"],
          credentials: [
            {
              label: "New Cred",
              loginId: "newuser@example.com",
            },
          ],
        },
      ],
      updates: [
        {
          stableId: existingStableId,
          title: "After Update Service", // タイトル変更
          // url, memo は undefined（既存値維持）
          credentials: [
            {
              stableId: existingCredStableId,
              label: "Updated Label", // ラベル更新（loginId, hintは維持）
            },
            {
              // stableId なし → 新規クレデンシャル追加
              label: "Added Sub Account",
              loginId: "sub@example.com",
            },
          ],
        },
      ],
    });

    expect(result.createdCount).toBe(1);
    expect(result.updatedCount).toBe(1);

    // 反映後のDB状態を検証
    await t.run(async (ctx) => {
      // 1. 新規レコードの検証
      const newRecords = await ctx.db
        .query("serviceRecords")
        .withIndex("by_family_stableId", (q) => q.eq("familyId", familyId))
        .collect();
      expect(newRecords.length).toBe(2);

      const created = newRecords.find((r) => r.title === "New Created Service");
      expect(created).toBeDefined();
      expect(created?.stableId).toBeDefined();

      // 2. 更新レコードの検証
      const updated = await ctx.db.get(existingRecId);
      expect(updated?.title).toBe("After Update Service");
      // 未指定の項目が維持されていること（空セル上書き破壊の防止）
      expect(updated?.url).toBe("https://before.com");
      expect(updated?.memo).toBe("Keep this memo");

      // クレデンシャルの検証
      const creds = await ctx.db
        .query("credentials")
        .withIndex("by_recordId", (q) => q.eq("recordId", existingRecId))
        .collect();
      expect(creds.length).toBe(2);

      const updatedCred = creds.find(
        (c) => c.stableId === existingCredStableId,
      );
      expect(updatedCred?.label).toBe("Updated Label");
      expect(updatedCred?.loginId).toBe("old@example.com"); // 維持
      expect(updatedCred?.passwordHint).toBe("keep_this_hint"); // 維持

      const addedCred = creds.find((c) => c.label === "Added Sub Account");
      expect(addedCred).toBeDefined();
      expect(addedCred?.stableId).toBeDefined();
    });
  });

  it("applyImportDiff: 存在しないstableIdを指定した場合はエラーとなり全体がロールバックされること", async () => {
    const t = convexTest(schema, modules);

    await t.run(async (ctx) => {
      const familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Rollback Family",
        updatedAt: Date.now(),
      });
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "rollback_user",
        email: "rollback@example.com",
        familyId,
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "rollback_user",
      email: "rollback@example.com",
    });

    await expect(
      user.mutation(api.records.applyImportDiff, {
        creates: [],
        updates: [
          {
            stableId: "non-existent-uuid",
            title: "Invalid",
            credentials: [],
          },
        ],
      }),
    ).rejects.toThrow("更新対象のレコードが見つかりません");
  });

  it("applyImportDiff: クレデンシャル数上限超過、不正クレデンシャルstableId、無効な管理者メールでエラーとなること", async () => {
    const t = convexTest(schema, modules);

    let recStableId = "";
    let userAccountId!: Id<"users">;
    let familyId!: Id<"families">;
    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Val Family",
        updatedAt: Date.now(),
      });
      userAccountId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "val_user",
        email: "val@example.com",
        familyId,
        updatedAt: Date.now(),
      });
      recStableId = crypto.randomUUID();
      await ctx.db.insert("serviceRecords", {
        title: "Val Service",
        userId: "val_user",
        accountId: userAccountId,
        familyId,
        sortKey: "val",
        ownerType: "family",
        ownerFamilyId: familyId,
        admins: [userAccountId],
        tags: [],
        stableId: recStableId,
        revision: 0,
        updatedByAccountId: userAccountId,
        isArchived: false,
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "val_user",
      email: "val@example.com",
    });

    // 1. クレデンシャル数上限 (10件超) エラー
    const tooManyCreds = Array.from({ length: 11 }, (_, i) => ({
      label: `Account ${i}`,
    }));
    await expect(
      user.mutation(api.records.applyImportDiff, {
        creates: [
          {
            title: "Too Many Creds",
            ownerType: "user",
            tags: [],
            credentials: tooManyCreds,
          },
        ],
        updates: [],
      }),
    ).rejects.toThrow("アカウント情報は10件まで登録できます");

    // 2. 存在しないクレデンシャル stableId エラー
    await expect(
      user.mutation(api.records.applyImportDiff, {
        creates: [],
        updates: [
          {
            stableId: recStableId,
            title: "Updated",
            credentials: [
              {
                stableId: "invalid-cred-uuid",
                label: "Not Found Cred",
              },
            ],
          },
        ],
      }),
    ).rejects.toThrow("更新対象のクレデンシャルが見つかりません");

    // 3. 家族内に存在しない管理者メールアドレスが指定された場合、エラーとせずスキップされインポート実行者がadminsに登録される
    const resultWithStrangerAdmin = await user.mutation(
      api.records.applyImportDiff,
      {
        creates: [
          {
            title: "Stranger Admin Fallback",
            ownerType: "family",
            adminEmails: ["stranger@example.com"],
            tags: [],
            credentials: [],
          },
        ],
        updates: [],
      },
    );
    expect(resultWithStrangerAdmin.createdCount).toBe(1);

    const createdWithStranger = await t.run(async (ctx) => {
      return await ctx.db
        .query("serviceRecords")
        .filter((q) => q.eq(q.field("title"), "Stranger Admin Fallback"))
        .first();
    });
    expect(createdWithStranger?.admins).toEqual([userAccountId]);
  });
});

describe("2.4 getRecords 検索・フィルタリング機能 (Convex版)", () => {
  it("読み仮名・URL・タグ・全角英数表記揺れ・ログインID、および半角/全角スペース AND 検索が正しく機能すること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;
    let userAccountId!: Id<"users">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Search Test Family",
        updatedAt: Date.now(),
      });

      userAccountId = await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        familyRole: "admin",
        userId: "search_user",
        email: "search@example.com",
        familyId,
        updatedAt: Date.now(),
      });

      // 1. Google
      const googleId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "search_user",
        accountId: userAccountId,
        revision: 0,
        updatedByAccountId: userAccountId,
        familyId,
        ownerFamilyId: familyId,
        title: "Google",
        titleReading: "グーグル",
        url: "https://google.com",
        sortKey: computeSortKey("Google"),
        ownerType: "family",
        admins: [userAccountId],
        tags: ["検索", "便利"],
        isArchived: false,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("credentials", {
        recordId: googleId,
        stableId: crypto.randomUUID(),
        label: "メイン",
        loginId: "testuser@gmail.com",
        order: 0,
        updatedAt: Date.now(),
      });

      // 2. Amazon
      const amazonId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "search_user",
        accountId: userAccountId,
        revision: 0,
        updatedByAccountId: userAccountId,
        familyId,
        ownerFamilyId: familyId,
        title: "Amazon",
        titleReading: "アマゾン",
        url: "https://amazon.co.jp",
        sortKey: computeSortKey("Amazon"),
        ownerType: "family",
        admins: [userAccountId],
        tags: ["ショッピング", "通販"],
        isArchived: false,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("credentials", {
        recordId: amazonId,
        stableId: crypto.randomUUID(),
        label: "個人用",
        loginId: "shopper",
        order: 0,
        updatedAt: Date.now(),
      });

      // 3. GitHub
      const githubId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "search_user",
        accountId: userAccountId,
        revision: 0,
        updatedByAccountId: userAccountId,
        familyId,
        ownerFamilyId: familyId,
        title: "GitHub",
        titleReading: "ギットハブ",
        url: "https://github.com",
        sortKey: computeSortKey("GitHub"),
        ownerType: "family",
        admins: [userAccountId],
        tags: ["開発", "仕事"],
        isArchived: false,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("credentials", {
        recordId: githubId,
        stableId: crypto.randomUUID(),
        label: "Work",
        loginId: "developer",
        order: 0,
        updatedAt: Date.now(),
      });

      // 4. Google Drive (スペース・中黒吸収テスト用)
      const driveId = await ctx.db.insert("serviceRecords", {
        stableId: crypto.randomUUID(),
        userId: "search_user",
        accountId: userAccountId,
        revision: 0,
        updatedByAccountId: userAccountId,
        familyId,
        ownerFamilyId: familyId,
        title: "Google Drive",
        titleReading: "グーグル・ドライブ",
        url: "https://drive.google.com",
        sortKey: computeSortKey("Google Drive"),
        ownerType: "family",
        admins: [userAccountId],
        tags: ["クラウド", "ストレージ"],
        isArchived: false,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("credentials", {
        recordId: driveId,
        stableId: crypto.randomUUID(),
        label: "Storage",
        loginId: "drive_user",
        order: 0,
        updatedAt: Date.now(),
      });
    });

    const user = t.withIdentity({
      subject: "search_user",
      email: "search@example.com",
    });

    // 1. 読み仮名（カタカナ）による検索
    const resReading = await user.query(api.records.getRecords, {
      q: "グーグル",
    });
    // Google, Google Drive の2件がヒット
    expect(resReading).toHaveLength(2);

    // 2. URL（ドメイン）による検索
    const resUrl = await user.query(api.records.getRecords, {
      q: "github.com",
    });
    expect(resUrl).toHaveLength(1);
    expect(resUrl[0]?.title).toBe("GitHub");

    // 3. タグ名による検索
    const resTag = await user.query(api.records.getRecords, { q: "仕事" });
    expect(resTag).toHaveLength(1);
    expect(resTag[0]?.title).toBe("GitHub");

    // 4. 全角英数（Ａｍａｚｏｎ）による表記揺れ検索
    const resFullWidth = await user.query(api.records.getRecords, {
      q: "Ａｍａｚｏｎ",
    });
    expect(resFullWidth).toHaveLength(1);
    expect(resFullWidth[0]?.title).toBe("Amazon");

    // 5. ログインIDによる検索
    const resLoginId = await user.query(api.records.getRecords, { q: "gmail" });
    expect(resLoginId).toHaveLength(1);
    expect(resLoginId[0]?.title).toBe("Google");

    // 6. 半角スペース区切りの AND 検索（タイトル × タグ）
    const resAndHalf = await user.query(api.records.getRecords, {
      q: "GitHub 仕事",
    });
    expect(resAndHalf).toHaveLength(1);
    expect(resAndHalf[0]?.title).toBe("GitHub");

    const resAndHalfMismatch = await user.query(api.records.getRecords, {
      q: "GitHub ショッピング",
    });
    expect(resAndHalfMismatch).toHaveLength(0);

    // 7. 全角スペース区切りの AND 検索（読み仮名　×　ログインID）
    const resAndFull = await user.query(api.records.getRecords, {
      q: "グーグル　gmail",
    });
    expect(resAndFull).toHaveLength(1);
    expect(resAndFull[0]?.title).toBe("Google");

    const resAndFullMismatch = await user.query(api.records.getRecords, {
      q: "グーグル　developer",
    });
    expect(resAndFullMismatch).toHaveLength(0);

    // 8. ひらがなによるカタカナ読み仮名の同一視検索 (Issue #376)
    const resHiragana = await user.query(api.records.getRecords, {
      q: "ぎっとはぶ",
    });
    expect(resHiragana).toHaveLength(1);
    expect(resHiragana[0]?.title).toBe("GitHub");

    // 9. スペース除去による検索 (Issue #376: 「GoogleDrive」で「Google Drive」がヒット)
    const resNoSpace = await user.query(api.records.getRecords, {
      q: "GoogleDrive",
    });
    expect(resNoSpace).toHaveLength(1);
    expect(resNoSpace[0]?.title).toBe("Google Drive");

    // 10. 中黒（・）の有無吸収 (Issue #376: 「グーグルドライブ」で「グーグル・ドライブ」がヒット)
    const resNoDot = await user.query(api.records.getRecords, {
      q: "グーグルドライブ",
    });
    expect(resNoDot).toHaveLength(1);
    expect(resNoDot[0]?.title).toBe("Google Drive");

    // 11. 検索語の中黒（・）による AND 検索
    const resDotAnd = await user.query(api.records.getRecords, {
      q: "グーグル・gmail",
    });
    expect(resDotAnd).toHaveLength(1);
    expect(resDotAnd[0]?.title).toBe("Google");
  });
});

describe("レコードのアーカイブ・復元機能テスト (Issue #154)", () => {
  it("アーカイブ・復元・一覧フィルタ（active / archived / all）が正しく動作すること", async () => {
    const t = convexTest(schema, modules);

    let familyId!: Id<"families">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Test Family",
        updatedAt: Date.now(),
      });
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        familyRole: "admin",
        userId: "admin_user",
        email: "admin@example.com",
        familyId,
      });
      await ctx.db.insert("users", {
        defaultOwnerType: "user",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        familyRole: "viewer",
        userId: "member_user",
        email: "member@example.com",
        familyId,
      });
    });

    const admin = t.withIdentity({ subject: "admin_user" });
    const member = t.withIdentity({ subject: "member_user" });

    // 1. レコード作成（初期状態は isArchived: false）
    const record1Id = await admin.mutation(api.records.createRecord, {
      title: "Service 1",
      credentials: [],
      tags: [],
      ownerType: "user",
    });
    const record2Id = await admin.mutation(api.records.createRecord, {
      title: "Service 2",
      credentials: [],
      tags: [],
      ownerType: "family",
    });

    // 初期状態: デフォルト（active）で2件取得
    const initialActive = await admin.query(api.records.getRecords, {});
    expect(initialActive).toHaveLength(2);
    expect(initialActive.map((r) => r._id)).toContain(record1Id);
    expect(initialActive.map((r) => r._id)).toContain(record2Id);

    // アーカイブ一覧は0件
    const initialArchived = await admin.query(api.records.getRecords, {
      archiveStatus: "archived",
    });
    expect(initialArchived).toHaveLength(0);

    // 2. record1 をアーカイブ
    await admin.mutation(api.records.archiveRecord, { id: record1Id });

    // 通常一覧（active）からは record1 が消え、record2 のみになる
    const afterArchiveActive = await admin.query(api.records.getRecords, {});
    expect(afterArchiveActive).toHaveLength(1);
    expect(afterArchiveActive[0]?._id).toBe(record2Id);

    // アーカイブ一覧には record1 のみが含まれる
    const afterArchiveArchived = await admin.query(api.records.getRecords, {
      archiveStatus: "archived",
    });
    expect(afterArchiveArchived).toHaveLength(1);
    expect(afterArchiveArchived[0]?._id).toBe(record1Id);
    expect(afterArchiveArchived[0]?.isArchived).toBe(true);
    expect(afterArchiveArchived[0]?.archivedAt).toBeDefined();

    // all 一覧には両方が含まれる
    const afterArchiveAll = await admin.query(api.records.getRecords, {
      archiveStatus: "all",
    });
    expect(afterArchiveAll).toHaveLength(2);

    // 3. 権限制御: 共有レコード（record2）に対して、管理者ではない member がアーカイブしようとするとエラー
    await expect(
      member.mutation(api.records.archiveRecord, { id: record2Id }),
    ).rejects.toThrow();

    // 4. 一括アーカイブ: record2 を一括アーカイブ
    const bulkArchiveResult = await admin.mutation(
      api.records.bulkArchiveRecords,
      {
        ids: [record2Id],
      },
    );
    expect(bulkArchiveResult.count).toBe(1);

    // 全てアーカイブ済みになったことを確認
    const allArchived = await admin.query(api.records.getRecords, {
      archiveStatus: "archived",
    });
    expect(allArchived).toHaveLength(2);

    // 5. 一括利用再開: record1 と record2 を一括利用再開
    const bulkUnarchiveResult = await admin.mutation(
      api.records.bulkUnarchiveRecords,
      {
        ids: [record1Id, record2Id],
      },
    );
    expect(bulkUnarchiveResult.count).toBe(2);

    // 利用中一覧に2件とも戻る
    const restoredActive = await admin.query(api.records.getRecords, {});
    expect(restoredActive).toHaveLength(2);

    // 6. 単体利用再開: 再度アーカイブして unarchiveRecord で利用再開
    await admin.mutation(api.records.archiveRecord, { id: record1Id });
    expect(
      (await admin.query(api.records.getRecords, { archiveStatus: "archived" }))
        .length,
    ).toBe(1);

    await admin.mutation(api.records.unarchiveRecord, { id: record1Id });
    expect(
      (await admin.query(api.records.getRecords, { archiveStatus: "archived" }))
        .length,
    ).toBe(0);
    expect(
      (await admin.query(api.records.getRecords, { archiveStatus: "active" }))
        .length,
    ).toBe(2);
  });

  describe("タグ管理・一括操作機能 (Issue #153)", () => {
    it("getTagManagementList: 権限に応じた管理可能/閲覧専用件数が集計され、タグ名順で取得できること", async () => {
      const t = convexTest(schema, modules);
      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let viewerAccountId!: Id<"users">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          name: "Tag Test Family",
          masterKeyEncrypted: "enc",
          masterKeyIv: "iv",
          masterKeySalt: "salt",
          kdfIterations: 1000,
          cryptoVersion: 1,
          updatedAt: Date.now(),
        });

        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          userId: "admin_user",
          email: "admin@example.com",
          familyId,
          familyRole: "admin",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        viewerAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          userId: "viewer_user",
          email: "viewer@example.com",
          familyId,
          familyRole: "viewer",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        // 共有レコード1 (viewerがadminに入っていない -> viewerにとっては閲覧専用)
        await ctx.db.insert("serviceRecords", {
          title: "共有レコード1",
          userId: "admin_user",
          accountId: adminAccountId,
          familyId,
          sortKey: "A001",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: ["仕事", "重要"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });

        // 共有レコード2 (viewerがadminsに入っている -> viewerにとっても管理可能)
        await ctx.db.insert("serviceRecords", {
          title: "共有レコード2",
          userId: "viewer_user",
          accountId: viewerAccountId,
          familyId,
          sortKey: "A002",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId, viewerAccountId],
          updatedByAccountId: viewerAccountId,
          tags: ["仕事", "趣味"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });
      });

      const adminClient = t.withIdentity({
        subject: "admin_user",
        email: "admin@example.com",
      });
      const viewerClient = t.withIdentity({
        subject: "viewer_user",
        email: "viewer@example.com",
      });

      // 管理者から見た集計（管理者は全共有レコードの管理者）
      const adminTags = await adminClient.query(
        api.records.getTagManagementList,
        {},
      );
      expect(adminTags).toEqual([
        {
          tag: "仕事",
          totalRecordCount: 2,
          manageableRecordCount: 2,
          readonlyRecordCount: 0,
        },
        {
          tag: "趣味",
          totalRecordCount: 1,
          manageableRecordCount: 1,
          readonlyRecordCount: 0,
        },
        {
          tag: "重要",
          totalRecordCount: 1,
          manageableRecordCount: 1,
          readonlyRecordCount: 0,
        },
      ]);

      // 閲覧者から見た集計（共有レコード1は個別管理者に含まれないため閲覧専用）
      const viewerTags = await viewerClient.query(
        api.records.getTagManagementList,
        {},
      );
      expect(viewerTags).toEqual([
        {
          tag: "仕事",
          totalRecordCount: 2,
          manageableRecordCount: 1,
          readonlyRecordCount: 1,
        },
        {
          tag: "趣味",
          totalRecordCount: 1,
          manageableRecordCount: 1,
          readonlyRecordCount: 0,
        },
        {
          tag: "重要",
          totalRecordCount: 1,
          manageableRecordCount: 0,
          readonlyRecordCount: 1,
        },
      ]);
    });

    it("previewTagOperation & mergeOrRenameTags: タグの統合・リネームと権限別スキップ、重複排除が正しく動作すること", async () => {
      const t = convexTest(schema, modules);
      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let viewerAccountId!: Id<"users">;
      let r1Id!: Id<"serviceRecords">;
      let r2Id!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          name: "Tag Test Family 2",
          masterKeyEncrypted: "enc",
          masterKeyIv: "iv",
          masterKeySalt: "salt",
          kdfIterations: 1000,
          cryptoVersion: 1,
          updatedAt: Date.now(),
        });

        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          userId: "admin_user_2",
          email: "admin2@example.com",
          familyId,
          familyRole: "admin",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        viewerAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          userId: "viewer_user_2",
          email: "viewer2@example.com",
          familyId,
          familyRole: "viewer",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        // r1: 管理者のみ管理可能。タグ: ["保険", "ほけん", "メイン"]
        r1Id = await ctx.db.insert("serviceRecords", {
          title: "保険レコードA",
          userId: "admin_user_2",
          accountId: adminAccountId,
          familyId,
          sortKey: "B001",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: ["保険", "ほけん", "メイン"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });

        // r2: viewerも管理可能。タグ: ["ほけん", "サブ"]
        r2Id = await ctx.db.insert("serviceRecords", {
          title: "保険レコードB",
          userId: "viewer_user_2",
          accountId: viewerAccountId,
          familyId,
          sortKey: "B002",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId, viewerAccountId],
          updatedByAccountId: viewerAccountId,
          tags: ["ほけん", "サブ"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });
      });

      const viewerClient = t.withIdentity({
        subject: "viewer_user_2",
        email: "viewer2@example.com",
      });

      // viewer からプレビュー: ["保険", "ほけん"] を "生命保険" に統合する場合
      const preview = await viewerClient.query(
        api.records.previewTagOperation,
        {
          sourceTags: ["保険", "ほけん"],
          targetTag: "生命保険",
        },
      );
      expect(preview.totalAffectedCount).toBe(2);
      expect(preview.manageableCount).toBe(1); // r2 のみ
      expect(preview.readonlyCount).toBe(1); // r1 はスキップ対象
      expect(preview.alreadyHasTargetCount).toBe(0);

      // viewer が統合を実行
      const mergeRes = await viewerClient.mutation(
        api.records.mergeOrRenameTags,
        {
          sourceTags: ["保険", "ほけん"],
          targetTag: "生命保険",
        },
      );
      expect(mergeRes.updatedCount).toBe(1);
      expect(mergeRes.skippedCount).toBe(1);

      // r1 (admin専用) は変更されずそのまま
      await t.run(async (ctx) => {
        const r1 = await ctx.db.get(r1Id);
        expect(r1?.tags).toEqual(["保険", "ほけん", "メイン"]);

        // r2 は "ほけん" が "生命保険" に変わり、"サブ" は維持
        const r2 = await ctx.db.get(r2Id);
        expect(r2?.tags).toEqual(["サブ", "生命保険"]);
      });

      // admin から残りの r1 に対して統合を実行
      const adminClient = t.withIdentity({
        subject: "admin_user_2",
        email: "admin2@example.com",
      });
      const adminMergeRes = await adminClient.mutation(
        api.records.mergeOrRenameTags,
        {
          sourceTags: ["保険", "ほけん"],
          targetTag: "生命保険",
        },
      );
      expect(adminMergeRes.updatedCount).toBe(1); // r1 が更新される
      expect(adminMergeRes.skippedCount).toBe(0);

      await t.run(async (ctx) => {
        const r1 = await ctx.db.get(r1Id);
        // "保険", "ほけん" の2つが "生命保険" 1つに重複排除されて統合
        expect(r1?.tags).toEqual(["メイン", "生命保険"]);
      });
    });

    it("bulkRemoveTags: 選択したレコード群から指定タグを一括で外せること", async () => {
      const t = convexTest(schema, modules);
      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let r1Id!: Id<"serviceRecords">;
      let r2Id!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          name: "Tag Test Family 3",
          masterKeyEncrypted: "enc",
          masterKeyIv: "iv",
          masterKeySalt: "salt",
          kdfIterations: 1000,
          cryptoVersion: 1,
          updatedAt: Date.now(),
        });

        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          userId: "admin_user_3",
          email: "admin3@example.com",
          familyId,
          familyRole: "admin",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });

        r1Id = await ctx.db.insert("serviceRecords", {
          title: "レコード1",
          userId: "admin_user_3",
          accountId: adminAccountId,
          familyId,
          sortKey: "C001",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: ["不要タグ", "重要", "仕事"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });

        r2Id = await ctx.db.insert("serviceRecords", {
          title: "レコード2",
          userId: "admin_user_3",
          accountId: adminAccountId,
          familyId,
          sortKey: "C002",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: ["不要タグ", "プライベート"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });
      });

      const adminClient = t.withIdentity({
        subject: "admin_user_3",
        email: "admin3@example.com",
      });

      const removeRes = await adminClient.mutation(api.records.bulkRemoveTags, {
        recordIds: [r1Id, r2Id],
        tagsToRemove: ["不要タグ"],
      });
      expect(removeRes.updatedCount).toBe(2);
      expect(removeRes.skippedCount).toBe(0);

      await t.run(async (ctx) => {
        const r1 = await ctx.db.get(r1Id);
        expect(r1?.tags).toEqual(["重要", "仕事"]);

        const r2 = await ctx.db.get(r2Id);
        expect(r2?.tags).toEqual(["プライベート"]);
      });
    });
  });

  describe("一括操作の権限制御と防御性 (Issue #355)", () => {
    it("権限外レコード混在時の一括アーカイブ（bulkArchiveRecords）で All or Nothing ロールバックが保証されること", async () => {
      const t = convexTest(schema, modules);

      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let memberAccountId!: Id<"users">;
      let memberPersonalRecordId!: Id<"serviceRecords">;
      let adminSharedRecordId!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          ...mockCryptoMaterials,
          name: "Bulk Auth Family",
          updatedAt: Date.now(),
        });

        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "admin",
          userId: "admin_user_auth",
          email: "admin_auth@example.com",
          familyId,
          updatedAt: Date.now(),
        });

        memberAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "viewer",
          userId: "member_user_auth",
          email: "member_auth@example.com",
          familyId,
          updatedAt: Date.now(),
        });

        // 一般メンバー個人のレコード（memberがアーカイブ可能）
        memberPersonalRecordId = await ctx.db.insert("serviceRecords", {
          title: "メンバー個人のレコード",
          userId: "member_user_auth",
          accountId: memberAccountId,
          familyId,
          sortKey: "M001",
          ownerType: "user",
          admins: [],
          updatedByAccountId: memberAccountId,
          tags: ["個人"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });

        // 家族管理者のみが管理できる共有レコード（memberは閲覧のみでアーカイブ不可）
        adminSharedRecordId = await ctx.db.insert("serviceRecords", {
          title: "管理者共有レコード",
          userId: "admin_user_auth",
          accountId: adminAccountId,
          familyId,
          sortKey: "A001",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: ["共有"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });
      });

      const memberClient = t.withIdentity({
        subject: "member_user_auth",
        email: "member_auth@example.com",
      });

      // member が両方を一括アーカイブしようとすると、権限不足で失敗する
      await expect(
        memberClient.mutation(api.records.bulkArchiveRecords, {
          ids: [memberPersonalRecordId, adminSharedRecordId],
        }),
      ).rejects.toThrow(/Access denied: admin rights required/);

      // All or Nothing 検証: 一部のみアーカイブされることなく、両レコードとも isArchived: false のまま残ること
      await t.run(async (ctx) => {
        const personalRec = await ctx.db.get(memberPersonalRecordId);
        const sharedRec = await ctx.db.get(adminSharedRecordId);
        expect(personalRec?.isArchived).toBe(false);
        expect(sharedRec?.isArchived).toBe(false);
      });
    });

    it("権限外レコード混在時の一括利用再開（bulkUnarchiveRecords）で All or Nothing ロールバックが保証されること", async () => {
      const t = convexTest(schema, modules);

      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let memberAccountId!: Id<"users">;
      let memberPersonalRecordId!: Id<"serviceRecords">;
      let adminSharedRecordId!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          ...mockCryptoMaterials,
          name: "Bulk Auth Family 2",
          updatedAt: Date.now(),
        });

        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "admin",
          userId: "admin_user_auth2",
          email: "admin_auth2@example.com",
          familyId,
          updatedAt: Date.now(),
        });

        memberAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "viewer",
          userId: "member_user_auth2",
          email: "member_auth2@example.com",
          familyId,
          updatedAt: Date.now(),
        });

        memberPersonalRecordId = await ctx.db.insert("serviceRecords", {
          title: "メンバーアーカイブ済み個人レコード",
          userId: "member_user_auth2",
          accountId: memberAccountId,
          familyId,
          sortKey: "M002",
          ownerType: "user",
          admins: [],
          updatedByAccountId: memberAccountId,
          tags: [],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: true,
          updatedAt: Date.now(),
        });

        adminSharedRecordId = await ctx.db.insert("serviceRecords", {
          title: "管理者アーカイブ済み共有レコード",
          userId: "admin_user_auth2",
          accountId: adminAccountId,
          familyId,
          sortKey: "A002",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: [],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: true,
          updatedAt: Date.now(),
        });
      });

      const memberClient = t.withIdentity({
        subject: "member_user_auth2",
        email: "member_auth2@example.com",
      });

      // member が両方を一括利用再開しようとすると失敗
      await expect(
        memberClient.mutation(api.records.bulkUnarchiveRecords, {
          ids: [memberPersonalRecordId, adminSharedRecordId],
        }),
      ).rejects.toThrow(/Access denied: admin rights required/);

      // All or Nothing 検証: 両レコードとも isArchived: true のまま変更されない
      await t.run(async (ctx) => {
        const personalRec = await ctx.db.get(memberPersonalRecordId);
        const sharedRec = await ctx.db.get(adminSharedRecordId);
        expect(personalRec?.isArchived).toBe(true);
        expect(sharedRec?.isArchived).toBe(true);
      });
    });

    it("権限外レコード混在時の一括削除（deleteRecords）で All or Nothing ロールバックが保証されること", async () => {
      const t = convexTest(schema, modules);

      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let memberAccountId!: Id<"users">;
      let memberPersonalRecordId!: Id<"serviceRecords">;
      let adminSharedRecordId!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          ...mockCryptoMaterials,
          name: "Bulk Auth Family 3",
          updatedAt: Date.now(),
        });

        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "admin",
          userId: "admin_user_auth3",
          email: "admin_auth3@example.com",
          familyId,
          updatedAt: Date.now(),
        });

        memberAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "viewer",
          userId: "member_user_auth3",
          email: "member_auth3@example.com",
          familyId,
          updatedAt: Date.now(),
        });

        memberPersonalRecordId = await ctx.db.insert("serviceRecords", {
          title: "削除予定個人レコード",
          userId: "member_user_auth3",
          accountId: memberAccountId,
          familyId,
          sortKey: "M003",
          ownerType: "user",
          admins: [],
          updatedByAccountId: memberAccountId,
          tags: [],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });

        adminSharedRecordId = await ctx.db.insert("serviceRecords", {
          title: "削除不可管理者共有レコード",
          userId: "admin_user_auth3",
          accountId: adminAccountId,
          familyId,
          sortKey: "A003",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: [],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });
      });

      const memberClient = t.withIdentity({
        subject: "member_user_auth3",
        email: "member_auth3@example.com",
      });

      // member が両方を一括削除しようとすると失敗
      await expect(
        memberClient.mutation(api.records.deleteRecords, {
          ids: [memberPersonalRecordId, adminSharedRecordId],
        }),
      ).rejects.toThrow(/Access denied: admin rights required/);

      // All or Nothing 検証: 削除権限のあった個人レコードも含めて一切削除されず、両方DBに存続すること
      await t.run(async (ctx) => {
        const personalRec = await ctx.db.get(memberPersonalRecordId);
        const sharedRec = await ctx.db.get(adminSharedRecordId);
        expect(personalRec).not.toBeNull();
        expect(sharedRec).not.toBeNull();
      });
    });
  });

  describe("Issue #370 是正項目テスト（認可・バリデーション・カスケード削除）", () => {
    it("bulkUpdateRecords: viewer は家族共有レコードを更新できず、admin 更新時に revision・updatedByAccountId・auditLog が記録されること", async () => {
      const t = convexTest(schema, modules);

      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let sharedRecordId!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          ...mockCryptoMaterials,
          name: "Issue370 Family",
          updatedAt: Date.now(),
        });
        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "admin",
          userId: "admin_370",
          email: "admin370@example.com",
          familyId,
          updatedAt: Date.now(),
        });
        await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "viewer",
          userId: "viewer_370",
          email: "viewer370@example.com",
          familyId,
          updatedAt: Date.now(),
        });
        sharedRecordId = await ctx.db.insert("serviceRecords", {
          title: "共有レコード370",
          userId: "admin_370",
          accountId: adminAccountId,
          familyId,
          sortKey: "S370",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: ["original"],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: 1000,
        });
      });

      const viewerClient = t.withIdentity({
        subject: "viewer_370",
        email: "viewer370@example.com",
      });
      const adminClient = t.withIdentity({
        subject: "admin_370",
        email: "admin370@example.com",
      });

      // 1. viewer の更新試行は Access denied
      await expect(
        viewerClient.mutation(api.records.bulkUpdateRecords, {
          ids: [sharedRecordId],
          data: { tags: ["viewer-tag"] },
        }),
      ).rejects.toThrow(/Access denied/);

      // 2. 51文字のタグ追加はバリデーションエラー
      await expect(
        adminClient.mutation(api.records.bulkUpdateRecords, {
          ids: [sharedRecordId],
          data: { tags: ["a".repeat(51)] },
        }),
      ).rejects.toThrow(/タグは50文字以内で入力してください/);

      // 3. admin の更新成功時、revision / updatedByAccountId / auditLog が更新される
      await adminClient.mutation(api.records.bulkUpdateRecords, {
        ids: [sharedRecordId],
        data: { tags: ["new-tag"] },
      });

      await t.run(async (ctx) => {
        const record = await ctx.db.get(sharedRecordId);
        expect(record?.tags).toContain("new-tag");
        expect(record?.revision).toBe(1);
        expect(record?.updatedByAccountId).toEqual(adminAccountId);

        // auditLog が記録されていること
        const logs = await ctx.db
          .query("auditLogs")
          .withIndex("by_family_createdAt", (q) => q.eq("familyId", familyId))
          .collect();
        const updateLog = logs.find(
          (l) => l.action === "RECORD_UPDATE" && l.recordId === sharedRecordId,
        );
        expect(updateLog).toBeDefined();
        expect(updateLog?.actorDisplayName).toBe("admin370@example.com");
      });
    });

    it("applyImportDiff: creates および updates で 50文字超過のタグを含むデータが Zod safeParse で拒否されること", async () => {
      const t = convexTest(schema, modules);

      let existingRecStableId = "";
      await t.run(async (ctx) => {
        const familyId = await ctx.db.insert("families", {
          ...mockCryptoMaterials,
          name: "DiffVal Family",
          updatedAt: Date.now(),
        });
        const userId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "admin",
          userId: "diffval_user",
          email: "diffval@example.com",
          familyId,
          updatedAt: Date.now(),
        });
        existingRecStableId = crypto.randomUUID();
        await ctx.db.insert("serviceRecords", {
          title: "DiffVal Existing",
          userId: "diffval_user",
          accountId: userId,
          familyId,
          sortKey: "diffval",
          ownerType: "user",
          admins: [],
          tags: [],
          stableId: existingRecStableId,
          revision: 0,
          updatedByAccountId: userId,
          isArchived: false,
          updatedAt: Date.now(),
        });
      });

      const client = t.withIdentity({
        subject: "diffval_user",
        email: "diffval@example.com",
      });

      // creates でタグ51文字
      await expect(
        client.mutation(api.records.applyImportDiff, {
          creates: [
            {
              title: "Invalid Tag Record",
              tags: ["t".repeat(51)],
              credentials: [],
            },
          ],
          updates: [],
        }),
      ).rejects.toThrow(/タグは50文字以内で入力してください/);

      // updates でタグ51文字
      await expect(
        client.mutation(api.records.applyImportDiff, {
          creates: [],
          updates: [
            {
              stableId: existingRecStableId,
              tags: ["u".repeat(51)],
              credentials: [],
            },
          ],
        }),
      ).rejects.toThrow(/タグは50文字以内で入力してください/);
    });

    it("startEditingSession & heartbeatEditingSession: viewer は共有レコードの編集セッションを開始・更新できないこと", async () => {
      const t = convexTest(schema, modules);

      let familyId!: Id<"families">;
      let adminAccountId!: Id<"users">;
      let sharedRecordId!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        familyId = await ctx.db.insert("families", {
          ...mockCryptoMaterials,
          name: "Session Family",
          updatedAt: Date.now(),
        });
        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "admin",
          userId: "session_admin",
          email: "session_admin@example.com",
          familyId,
          updatedAt: Date.now(),
        });
        await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "viewer",
          userId: "session_viewer",
          email: "session_viewer@example.com",
          familyId,
          updatedAt: Date.now(),
        });
        sharedRecordId = await ctx.db.insert("serviceRecords", {
          title: "Session Record",
          userId: "session_admin",
          accountId: adminAccountId,
          familyId,
          sortKey: "SESS",
          ownerType: "family",
          ownerFamilyId: familyId,
          admins: [adminAccountId],
          updatedByAccountId: adminAccountId,
          tags: [],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });
      });

      const viewerClient = t.withIdentity({
        subject: "session_viewer",
        email: "session_viewer@example.com",
      });

      // viewer は startEditingSession 拒否
      await expect(
        viewerClient.mutation(api.records.startEditingSession, {
          recordId: sharedRecordId,
        }),
      ).rejects.toThrow(/Access denied: admin rights required/);

      // viewer は heartbeatEditingSession 拒否
      await expect(
        viewerClient.mutation(api.records.heartbeatEditingSession, {
          recordId: sharedRecordId,
        }),
      ).rejects.toThrow(/Access denied: admin rights required/);
    });

    it("cascadeDeleteRecord: レコード削除時に紐づく recordEditingSessions と viewLogs も同時に削除されること", async () => {
      const t = convexTest(schema, modules);

      let adminAccountId!: Id<"users">;
      let recordId!: Id<"serviceRecords">;

      await t.run(async (ctx) => {
        const familyId = await ctx.db.insert("families", {
          ...mockCryptoMaterials,
          name: "Cascade Family",
          updatedAt: Date.now(),
        });
        adminAccountId = await ctx.db.insert("users", {
          defaultOwnerType: "user",
          createdAt: Date.now(),
          familyRole: "admin",
          userId: "cascade_admin",
          email: "cascade_admin@example.com",
          familyId,
          updatedAt: Date.now(),
        });
        recordId = await ctx.db.insert("serviceRecords", {
          title: "Cascade Target",
          userId: "cascade_admin",
          accountId: adminAccountId,
          familyId,
          sortKey: "CASC",
          ownerType: "user",
          admins: [],
          updatedByAccountId: adminAccountId,
          tags: [],
          stableId: crypto.randomUUID(),
          revision: 0,
          isArchived: false,
          updatedAt: Date.now(),
        });

        // 紐づく credentials, recordEditingSessions, viewLogs を挿入
        await ctx.db.insert("credentials", {
          recordId,
          stableId: crypto.randomUUID(),
          label: "Test Cred",
          loginId: "test@example.com",
          updatedAt: Date.now(),
        });
        await ctx.db.insert("recordEditingSessions", {
          recordId,
          accountId: adminAccountId,
          updatedAt: Date.now(),
        });
        await ctx.db.insert("viewLogs", {
          recordId,
          accountId: adminAccountId,
          userId: "cascade_admin",
          actorDisplayName: "cascade_admin",
          createdAt: Date.now(),
        });
      });

      const client = t.withIdentity({
        subject: "cascade_admin",
        email: "cascade_admin@example.com",
      });

      // 単一レコード削除を実行
      await client.mutation(api.records.deleteRecord, {
        id: recordId,
      });

      // DB 内の全関連テーブルから削除されていることを検証
      await t.run(async (ctx) => {
        const rec = await ctx.db.get(recordId);
        expect(rec).toBeNull();

        const creds = await ctx.db
          .query("credentials")
          .withIndex("by_recordId", (q) => q.eq("recordId", recordId))
          .collect();
        expect(creds.length).toBe(0);

        const sessions = await ctx.db
          .query("recordEditingSessions")
          .withIndex("by_recordId", (q) => q.eq("recordId", recordId))
          .collect();
        expect(sessions.length).toBe(0);

        const logs = await ctx.db
          .query("viewLogs")
          .withIndex("by_recordId_createdAt", (q) => q.eq("recordId", recordId))
          .collect();
        expect(logs.length).toBe(0);
      });
    });

    describe("Issue 383: タグ操作時の revision 更新と楽観ロック競合検知", () => {
      it("mergeOrRenameTags: タグ変更時に revision がインクリメントされ、古い revision での保存が拒否されること", async () => {
        const t = convexTest(schema, modules);
        let familyId!: Id<"families">;
        let userId!: Id<"users">;
        let recordId!: Id<"serviceRecords">;

        await t.run(async (ctx) => {
          familyId = await ctx.db.insert("families", {
            ...mockCryptoMaterials,
            name: "Tag Revision Family",
            updatedAt: Date.now(),
          });
          userId = await ctx.db.insert("users", {
            defaultOwnerType: "user",
            userId: "tag_user",
            email: "tag_user@example.com",
            familyId,
            familyRole: "admin",
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          recordId = await ctx.db.insert("serviceRecords", {
            title: "Tag Record",
            sortKey: "tag_record",
            accountId: userId,
            userId: "tag_user",
            familyId,
            ownerType: "user",
            admins: [],
            updatedByAccountId: userId,
            stableId: crypto.randomUUID(),
            isArchived: false,
            tags: ["旧タグ", "固定タグ"],
            revision: 0,
            updatedAt: Date.now(),
          });
        });

        const client = t.withIdentity({
          subject: "tag_user",
          email: "tag_user@example.com",
        });

        // 1. タグ名を変更・統合 (旧タグ -> 新タグ)
        const result = await client.mutation(api.records.mergeOrRenameTags, {
          sourceTags: ["旧タグ"],
          targetTag: "新タグ",
        });
        expect(result.updatedCount).toBe(1);

        // レコードの revision が 1 に増加していること
        const updatedRec = await t.run(async (ctx) => ctx.db.get(recordId));
        expect(updatedRec?.tags).toEqual(["固定タグ", "新タグ"]);
        expect(updatedRec?.revision).toBe(1);

        // 2. 編集画面が古い revision 0 のまま通常保存 (updateRecord) を試みた場合、競合として拒否されること！
        await expect(
          client.mutation(api.records.updateRecord, {
            id: recordId,
            revision: 0, // 古い revision
            data: {
              title: "古い編集画面からの保存",
              tags: ["旧タグ", "固定タグ"],
              credentials: [],
            },
          }),
        ).rejects.toThrow(/CONFLICT/);

        // 最新の revision 1 での保存は成功すること
        await client.mutation(api.records.updateRecord, {
          id: recordId,
          revision: 1, // 正しい最新 revision
          data: {
            title: "最新画面からの保存",
            tags: ["新タグ", "固定タグ"],
            credentials: [],
          },
        });

        // 3. 存在しないタグへの変更操作では revision が増えないこと
        const noOpResult = await client.mutation(
          api.records.mergeOrRenameTags,
          {
            sourceTags: ["存在しないタグ"],
            targetTag: "別タグ",
          },
        );
        expect(noOpResult.updatedCount).toBe(0);

        const afterNoOpRec = await t.run(async (ctx) => ctx.db.get(recordId));
        expect(afterNoOpRec?.revision).toBe(2); // updateRecord で 1->2 になった後のまま
      });

      it("bulkRemoveTags: タグ一括削除時に revision がインクリメントされ、古い revision での保存が拒否されること", async () => {
        const t = convexTest(schema, modules);
        let familyId!: Id<"families">;
        let userId!: Id<"users">;
        let recordId!: Id<"serviceRecords">;

        await t.run(async (ctx) => {
          familyId = await ctx.db.insert("families", {
            ...mockCryptoMaterials,
            name: "Bulk Tag Family",
            updatedAt: Date.now(),
          });
          userId = await ctx.db.insert("users", {
            defaultOwnerType: "user",
            userId: "bulk_user",
            email: "bulk_user@example.com",
            familyId,
            familyRole: "admin",
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          recordId = await ctx.db.insert("serviceRecords", {
            title: "Bulk Tag Record",
            sortKey: "bulk_tag_record",
            accountId: userId,
            userId: "bulk_user",
            familyId,
            ownerType: "user",
            admins: [],
            updatedByAccountId: userId,
            stableId: crypto.randomUUID(),
            isArchived: false,
            tags: ["削除対象タグ", "残るタグ"],
            revision: 0,
            updatedAt: Date.now(),
          });
        });

        const client = t.withIdentity({
          subject: "bulk_user",
          email: "bulk_user@example.com",
        });

        // 1. タグを一括削除
        const result = await client.mutation(api.records.bulkRemoveTags, {
          recordIds: [recordId],
          tagsToRemove: ["削除対象タグ"],
        });
        expect(result.updatedCount).toBe(1);

        // revision が 1 に増加していること
        const updatedRec = await t.run(async (ctx) => ctx.db.get(recordId));
        expect(updatedRec?.tags).toEqual(["残るタグ"]);
        expect(updatedRec?.revision).toBe(1);

        // 2. 古い revision 0 での保存が競合として拒否されること
        await expect(
          client.mutation(api.records.updateRecord, {
            id: recordId,
            revision: 0,
            data: {
              title: "古い保存",
              tags: ["残るタグ"],
              credentials: [],
            },
          }),
        ).rejects.toThrow(/CONFLICT/);

        // 3. 対象タグを持たないレコードに対する bulkRemoveTags では revision が増加しないこと
        const noOpResult = await client.mutation(api.records.bulkRemoveTags, {
          recordIds: [recordId],
          tagsToRemove: ["すでにないタグ"],
        });
        expect(noOpResult.updatedCount).toBe(0);

        const afterNoOpRec = await t.run(async (ctx) => ctx.db.get(recordId));
        expect(afterNoOpRec?.revision).toBe(1);
      });
    });
  });
});

describe("デフォルト共有設定 (defaultOwnerType) に基づくレコード作成・CSVインポートの検証", () => {
  it("defaultOwnerType='family' の場合、createRecord / importRecords / applyImportDiff(creates) で ownerType 省略時に共有レコードが作成され、明示指定 'user' と UPDATE 空欄維持は優先されること", async () => {
    const t = convexTest(schema, modules);
    let familyId!: Id<"families">;
    let viewerAccId!: Id<"users">;
    let existingPersonalStableId!: string;
    let existingPersonalId!: Id<"serviceRecords">;

    await t.run(async (ctx) => {
      familyId = await ctx.db.insert("families", {
        ...mockCryptoMaterials,
        name: "Default OwnerType Family",
        updatedAt: Date.now(),
      });
      viewerAccId = await ctx.db.insert("users", {
        userId: "viewer_default_family",
        email: "viewer-default@example.com",
        familyId,
        familyRole: "viewer",
        defaultOwnerType: "family",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      existingPersonalStableId = crypto.randomUUID();
      existingPersonalId = await ctx.db.insert("serviceRecords", {
        title: "Existing Personal",
        sortKey: "existing",
        accountId: viewerAccId,
        userId: "viewer_default_family",
        familyId,
        ownerType: "user",
        admins: [],
        tags: [],
        stableId: existingPersonalStableId,
        revision: 0,
        isArchived: false,
        updatedAt: Date.now(),
        updatedByAccountId: viewerAccId,
      });
    });

    const viewerClient = t.withIdentity({
      subject: "viewer_default_family",
      email: "viewer-default@example.com",
    });

    // 1. createRecord で ownerType 省略 → defaultOwnerType("family") が適用され viewer は admins に追加
    const recDefaultId = await viewerClient.mutation(api.records.createRecord, {
      title: "Created With Default Family",
      credentials: [],
      tags: [],
    });
    // 2. createRecord で明示的に "user" を指定 → 指定値 "user" が優先される
    const recExplicitUserId = await viewerClient.mutation(
      api.records.createRecord,
      {
        title: "Created Explicit User",
        ownerType: "user",
        credentials: [],
        tags: [],
      },
    );

    // 3. applyImportDiff: CREATE (ownerType 省略 → family) と UPDATE (ownerType 省略 → 既存 user を維持)
    const diffRes = await viewerClient.mutation(api.records.applyImportDiff, {
      creates: [
        {
          title: "Diff Created Default Family",
          tags: [],
          credentials: [],
        },
        {
          title: "Diff Created Explicit User",
          ownerType: "user",
          tags: [],
          credentials: [],
        },
      ],
      updates: [
        {
          stableId: existingPersonalStableId,
          memo: "Updated Memo Only",
          credentials: [],
        },
      ],
    });
    expect(diffRes).toEqual({ createdCount: 2, updatedCount: 1 });

    // 4. importRecords で ownerType 省略 → defaultOwnerType("family") が適用されること
    const importRes = await viewerClient.mutation(api.records.importRecords, {
      records: [
        {
          title: "Legacy Import Default Family",
          tags: [],
          credentials: [],
        },
      ],
    });
    expect(importRes.successes).toBe(1);

    await t.run(async (ctx) => {
      const recDefault = await ctx.db.get(recDefaultId);
      expect(recDefault?.ownerType).toBe("family");
      expect(recDefault?.ownerFamilyId).toBe(familyId);
      expect(recDefault?.admins).toEqual([viewerAccId]);

      const recExplicit = await ctx.db.get(recExplicitUserId);
      expect(recExplicit?.ownerType).toBe("user");
      expect(recExplicit?.ownerFamilyId).toBeUndefined();

      const all = await ctx.db
        .query("serviceRecords")
        .withIndex("by_family_sortKey", (q) => q.eq("familyId", familyId))
        .collect();

      const diffCreated = all.find(
        (r) => r.title === "Diff Created Default Family",
      );
      expect(diffCreated?.ownerType).toBe("family");
      expect(diffCreated?.ownerFamilyId).toBe(familyId);
      expect(diffCreated?.admins).toEqual([viewerAccId]);

      const diffExplicitUser = all.find(
        (r) => r.title === "Diff Created Explicit User",
      );
      expect(diffExplicitUser?.ownerType).toBe("user");

      const updatedPersonal = await ctx.db.get(existingPersonalId);
      expect(updatedPersonal?.memo).toBe("Updated Memo Only");
      expect(updatedPersonal?.ownerType).toBe("user");

      const legacyImported = all.find(
        (r) => r.title === "Legacy Import Default Family",
      );
      expect(legacyImported?.ownerType).toBe("family");
      expect(legacyImported?.ownerFamilyId).toBe(familyId);
    });
  });
});
