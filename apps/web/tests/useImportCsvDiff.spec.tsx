// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useImportCsvDiff } from "@/hooks/useImportCsvDiff";

const mockQuery = vi.fn();
const mockMutation = vi.fn();

const mockAction = vi.fn().mockResolvedValue({});

vi.mock("convex/react", () => ({
  useConvex: () => ({
    query: mockQuery,
    action: mockAction,
  }),
  useMutation: () => mockMutation,
}));

vi.mock("@/components/PasscodeProvider", () => ({
  usePasscode: () => ({
    masterKey: {},
    requireUnlock: vi.fn().mockResolvedValue(true),
    encryptHint: vi.fn().mockResolvedValue({
      encrypted: "enc",
      iv: "iv",
      dekEncrypted: "dekEnc",
      dekIv: "dekIv",
    }),
  }),
}));

const mockToast = {
  error: vi.fn(),
  success: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
  info: vi.fn(),
};

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => mockToast.error(...args),
    success: (...args: unknown[]) => mockToast.success(...args),
    loading: (...args: unknown[]) => mockToast.loading(...args),
    dismiss: (...args: unknown[]) => mockToast.dismiss(...args),
    info: (...args: unknown[]) => mockToast.info(...args),
  },
}));

describe("useImportCsvDiff - パースエラー制御と生エラー非露出", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery.mockImplementation(() => {
      // getRecordsForDiffImport
      return Promise.resolve([]);
    });
  });

  it("FieldMismatch（列数不一致）の行があっても全体中断せず、該当行のみ ERROR に分類され正常行はプレビューされること", async () => {
    const { result } = renderHook(() => useImportCsvDiff());

    // 1行目は正常、2行目は列数不足（FieldMismatch）、3行目は正常
    const csvContent = [
      "Title,Url,LoginId,PasswordHint",
      "ServiceA,https://a.com,userA,hintA",
      "ServiceB,https://b.com", // 列数不足
      "ServiceC,https://c.com,userC,hintC",
    ].join("\n");

    const file = new File([csvContent], "test_mismatch.csv", {
      type: "text/csv",
    });

    await act(async () => {
      await result.current.handleFileSelect(file);
    });

    // 全体エラー中断されず、プレビューが開くこと
    expect(result.current.isPreviewOpen).toBe(true);
    expect(result.current.diffItems).toHaveLength(3);

    // 1行目: 正常に CREATE
    expect(result.current.diffItems[0]?.action).toBe("CREATE");
    expect(result.current.diffItems[0]?.title).toBe("ServiceA");

    // 2行目: FieldMismatch のため ERROR に分類されること
    expect(result.current.diffItems[1]?.action).toBe("ERROR");
    expect(result.current.diffItems[1]?.errorReason).toBe(
      "列の数がヘッダーと一致しません（不正な行）",
    );

    // 3行目: 正常に CREATE
    expect(result.current.diffItems[2]?.action).toBe("CREATE");
    expect(result.current.diffItems[2]?.title).toBe("ServiceC");

    // 生エラートーストが表示されていないこと
    expect(mockToast.error).not.toHaveBeenCalledWith(
      expect.stringContaining("Too few fields"),
    );
  });

  it("Quotes（ダブルクォート不整合）エラーの場合は安全のため全体中断し、固定日本語メッセージが表示されること", async () => {
    const { result } = renderHook(() => useImportCsvDiff());

    // 閉じられていないクォート
    const csvContent = [
      "Title,Url,LoginId,PasswordHint",
      'ServiceA,"https://a.com,userA,hintA',
    ].join("\n");

    const file = new File([csvContent], "test_quotes.csv", {
      type: "text/csv",
    });

    await act(async () => {
      await result.current.handleFileSelect(file);
    });

    // プレビューは開かない
    expect(result.current.isPreviewOpen).toBe(false);

    // 安全な固定日本語メッセージが表示され、生の例外文字列は露出しないこと
    expect(mockToast.error).toHaveBeenCalledWith(
      "CSVファイルの形式が不正です。ダブルクォートの対応関係を確認してください。",
      expect.anything(),
    );
  });

  it("解析処理で予期しない例外が発生した場合も、生の例外メッセージを露出せず固定メッセージを表示すること", async () => {
    mockQuery.mockRejectedValueOnce(
      new Error("Convex connection lost: secret_internal_db_error_12345"),
    );

    const { result } = renderHook(() => useImportCsvDiff());

    const csvContent = [
      "Title,Url,LoginId,PasswordHint",
      "ServiceA,https://a.com,userA,hintA",
    ].join("\n");

    const file = new File([csvContent], "valid.csv", { type: "text/csv" });

    await act(async () => {
      await result.current.handleFileSelect(file);
    });

    // 生のエラーメッセージ（secret_internal_db_error_12345）が露出していないこと
    expect(mockToast.error).not.toHaveBeenCalledWith(
      expect.stringContaining("secret_internal_db_error_12345"),
      expect.anything(),
    );
    // 安全な固定メッセージが表示されること
    expect(mockToast.error).toHaveBeenCalledWith(
      "CSV解析中にエラーが発生しました。ファイル形式をご確認ください。",
      expect.anything(),
    );
  });
});

describe("resolveCreateOwnerType & defaultOwnerType の検証", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery.mockImplementation((_queryRef: unknown) => {
      // 1st query: getRecordsForDiffImport ([]), 2nd query: getFamilyMembers
      return Promise.resolve([]);
    });
  });

  it("resolveCreateOwnerType: 空欄・未指定時のみデフォルト共有設定を採用し、明示値 (user/family) を優先、非空の不正値は null を返すこと", async () => {
    const { resolveCreateOwnerType } = await import("@/hooks/useImportCsvDiff");
    expect(resolveCreateOwnerType(undefined, "user")).toBe("user");
    expect(resolveCreateOwnerType("", "family")).toBe("family");
    expect(resolveCreateOwnerType("   ", "family")).toBe("family");
    expect(resolveCreateOwnerType("user", "family")).toBe("user");
    expect(resolveCreateOwnerType(" USER ", "family")).toBe("user");
    expect(resolveCreateOwnerType("family", "user")).toBe("family");
    expect(resolveCreateOwnerType(" Family ", "user")).toBe("family");
    expect(resolveCreateOwnerType("usre", "family")).toBeNull();
    expect(resolveCreateOwnerType("invalid", "user")).toBeNull();
  });

  it("useImportCsvDiff({ defaultOwnerType: 'family' }): OwnerType 未指定/空欄の新規作成行に 'family' が適用され、明示 'user' が維持され、非空の不正値は ERROR として確定対象から除外されること", async () => {
    mockQuery
      .mockResolvedValueOnce([]) // getRecordsForDiffImport
      .mockResolvedValueOnce({
        users: [{ email: "member@example.com" }],
      }); // getFamilyMembers
    mockMutation.mockResolvedValueOnce({ createdCount: 2, updatedCount: 0 });

    const { result } = renderHook(() =>
      useImportCsvDiff({ defaultOwnerType: "family" }),
    );

    const csvContent = [
      "Title,OwnerType,Admins,LoginID1",
      "DefaultFamilyRow,,outsider@example.com,u1@example.com",
      "ExplicitUserRow, USER ,outsider@example.com,u2@example.com",
      "TypoOwnerTypeRow,usre,,u3@example.com",
    ].join("\n");

    const file = new File([csvContent], "default_owner.csv", {
      type: "text/csv",
    });

    await act(async () => {
      await result.current.handleFileSelect(file);
    });

    expect(result.current.isPreviewOpen).toBe(true);
    expect(result.current.diffItems).toHaveLength(3);

    const item0 = result.current.diffItems[0];
    expect(item0?.action).toBe("CREATE");
    expect(item0?.createPayload?.ownerType).toBe("family");
    expect(item0?.warnings?.[0]).toContain(
      "家族外メンバー (outsider@example.com)",
    );

    const item1 = result.current.diffItems[1];
    expect(item1?.action).toBe("CREATE");
    expect(item1?.createPayload?.ownerType).toBe("user");
    expect(item1?.warnings).toBeUndefined();

    const item2 = result.current.diffItems[2];
    expect(item2?.action).toBe("ERROR");
    expect(item2?.createPayload).toBeUndefined();
    expect(item2?.errorReason).toContain("OwnerType");
    expect(item2?.errorReason).toContain("usre");

    // 全行インデックスを渡しても ERROR 行は creates に含まれないこと
    await act(async () => {
      await result.current.applyDiff(new Set([0, 1, 2]));
    });
    expect(mockMutation).toHaveBeenCalledTimes(1);
    const mutationPayload = mockMutation.mock.calls[0]?.[0] as {
      creates: Array<{ title: string; ownerType: string }>;
    };
    expect(mutationPayload.creates).toHaveLength(2);
    expect(mutationPayload.creates.map((c) => c.title)).toEqual([
      "DefaultFamilyRow",
      "ExplicitUserRow",
    ]);
  });

  it("プレビュー解析後に defaultOwnerType が変更された場合、applyDiff は反映を中断して再解析を促すこと", async () => {
    mockQuery.mockResolvedValueOnce([]).mockResolvedValueOnce({ users: [] });

    const { result, rerender } = renderHook(
      ({ defaultOwnerType }: { defaultOwnerType: "user" | "family" }) =>
        useImportCsvDiff({ defaultOwnerType }),
      { initialProps: { defaultOwnerType: "family" } },
    );

    const file = new File(["Title,OwnerType\nServiceA,"], "change_after.csv", {
      type: "text/csv",
    });

    await act(async () => {
      await result.current.handleFileSelect(file);
    });
    expect(result.current.isPreviewOpen).toBe(true);

    // 確定前に defaultOwnerType を変更
    rerender({ defaultOwnerType: "user" });

    let applyResult: { createdCount: number; updatedCount: number } | null =
      null;
    await act(async () => {
      applyResult = await result.current.applyDiff(new Set([0]));
    });

    expect(applyResult).toBeNull();
    expect(mockMutation).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith(
      "アカウントまたはデフォルト共有設定が変更されたため、反映を中断しました。CSVファイルを再度読み込んでください。",
      expect.anything(),
    );
  });

  it("CSV 解析中に defaultOwnerType が変更された場合、古い解析結果を確定可能にせずリセットして再解析を促すこと", async () => {
    let resolveQuery: ((value: unknown) => void) | undefined;
    mockQuery
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveQuery = resolve;
          }),
      )
      .mockResolvedValueOnce({ users: [] });

    const { result, rerender } = renderHook(
      ({ defaultOwnerType }: { defaultOwnerType: "user" | "family" }) =>
        useImportCsvDiff({ defaultOwnerType }),
      { initialProps: { defaultOwnerType: "family" } },
    );

    const file = new File(["Title,OwnerType\nServiceA,"], "change_during.csv", {
      type: "text/csv",
    });

    let selectPromise: Promise<void> | undefined;
    await act(async () => {
      selectPromise = result.current.handleFileSelect(file);
    });

    await vi.waitFor(() => {
      expect(resolveQuery).toBeDefined();
    });

    // 解析途中に defaultOwnerType を変更
    rerender({ defaultOwnerType: "user" });

    await act(async () => {
      resolveQuery?.([]);
      await selectPromise;
    });

    expect(result.current.isPreviewOpen).toBe(false);
    expect(result.current.diffItems).toHaveLength(0);
    expect(mockToast.error).toHaveBeenCalledWith(
      "解析中にアカウントまたはデフォルト共有設定が変更されました。CSVファイルを再度読み込んでください。",
      expect.anything(),
    );
  });
});
