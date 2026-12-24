import { api } from "@poohma/backend/api";
import type { Id } from "@poohma/backend/dataModel";
import { groupRecordsByIndex } from "@poohma/shared/utils/index-group";
import {
  createFileRoute,
  getRouteApi,
  Link,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  FileSpreadsheet,
  Globe,
  LayoutGrid,
  List,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  lazy,
  type SubmitEvent,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { z } from "zod";
import { DashboardEmptyState } from "@/components/dashboard/DashboardEmptyState";
import {
  DashboardTagCloud,
  TagCloudSkeleton,
} from "@/components/dashboard/DashboardTagCloud";
import {
  ScopeFilterChip,
  type ScopeFilterType,
} from "@/components/dashboard/ScopeFilterChip";
import { IndexScrollBar } from "@/components/IndexScrollBar";
import { OnboardingBanner } from "@/components/onboarding/OnboardingBanner";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";
import { OnboardingTour } from "@/components/onboarding/OnboardingTour";
import { RecordThumbnail } from "@/components/records/RecordThumbnail";
import { Skeleton } from "@/components/ui/skeleton";
import { TagInput } from "@/components/ui/tag-input";
import { useAccount } from "@/hooks/useAccount";
import { useOnboarding } from "@/hooks/useOnboarding";
import { usePersistentQuery } from "@/hooks/usePersistentQuery";
import {
  dashboardPart1Steps,
  dashboardPart2Steps,
  manualDashboardSteps,
} from "@/lib/onboarding/tours";
import { cn } from "@/lib/utils";
import {
  getDashboardPrefs,
  setDashboardPrefs,
} from "@/services/prefs.functions";

const searchSchema = z.object({
  q: z.string().optional(),
  tag: z.string().optional(),
  filter: z.enum(["all", "personal", "shared"]).optional(),
  sort: z
    .enum([
      "name-asc",
      "name-desc",
      "url-asc",
      "url-desc",
      "date-asc",
      "date-desc",
      "updatedAt-asc",
      "updatedAt-desc",
    ])
    .optional(),
  view: z.enum(["card", "list"]).optional(),
  archiveStatus: z.enum(["active", "archived", "all"]).optional(),
  onboarding: z.string().optional(),
});

export type DashboardSearchParams = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/(app)/dashboard")({
  validateSearch: searchSchema,
  beforeLoad: async () => {
    const prefs = await getDashboardPrefs();
    return { prefs };
  },
  loaderDeps: ({ search: { q, tag, filter, sort, view, archiveStatus } }) => ({
    q,
    tag,
    filter,
    sort,
    view,
    archiveStatus,
  }),
  loader: async ({
    context,
    deps: { q, tag, filter, sort, view, archiveStatus },
  }) => {
    return {
      user: context.user ?? null,
      prefs: context.prefs,
      searchParams: { q, tag, filter, sort, view, archiveStatus },
    };
  },
  component: RouteComponent,
});

const BulkAdminModal = lazy(() =>
  import("@/components/records/BulkAdminModal").then((m) => ({
    default: m.BulkAdminModal,
  })),
);
const BulkVisibilityModal = lazy(() =>
  import("@/components/records/BulkVisibilityModal").then((m) => ({
    default: m.BulkVisibilityModal,
  })),
);

// レコード一覧用のスケルトン
function RecordListSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: Skeleton component uses index as key
          key={i}
          className="flex flex-row md:flex-col overflow-hidden rounded-lg bg-card shadow-card block border border-border/50"
        >
          <Skeleton className="aspect-square w-28 shrink-0 md:aspect-video md:w-full rounded-none" />
          <div className="flex flex-1 flex-col justify-center p-3 md:p-4 gap-2 md:gap-4">
            <Skeleton className="h-5 md:h-6 w-3/4" />
            <div className="flex gap-1">
              <Skeleton className="h-4 md:h-5 w-12 rounded-full" />
              <Skeleton className="h-4 md:h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="mt-auto hidden h-[34px] w-full rounded-md md:block" />
          </div>
        </div>
      ))}
    </div>
  );
}

const routeApi = getRouteApi("/(app)/dashboard");

type SortParam = NonNullable<DashboardSearchParams["sort"]>;

/** レコードの検索・並び替え・一括操作を提供するダッシュボード画面。 */
function RouteComponent() {
  const { prefs, searchParams } = routeApi.useLoaderData();
  const navigate = useNavigate({ from: "/dashboard" });

  const sortParam =
    (searchParams.sort as SortParam) || (prefs.sort as SortParam) || "name-asc";

  const currentFilter = (searchParams.filter as ScopeFilterType) || "all";

  const [searchInput, setSearchInput] = useState(searchParams.q || "");
  const [isComposing, setIsComposing] = useState(false);

  useEffect(() => {
    setSearchInput(searchParams.q || "");
  }, [searchParams.q]);

  // デバウンス自動検索（250ms）
  useEffect(() => {
    if (isComposing) return;

    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      const currentQ = searchParams.q || "";
      if (trimmed !== currentQ) {
        navigate({
          replace: true,
          search: (prev) => ({
            ...prev,
            q: trimmed || undefined,
          }),
        });
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchInput, searchParams.q, navigate, isComposing]);

  const handleClearSearch = () => {
    setSearchInput("");
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        q: undefined,
      }),
    });
  };

  const handleFilterChange = (newFilter: ScopeFilterType) => {
    navigate({
      search: (prev) => ({
        ...prev,
        filter: newFilter === "all" ? undefined : newFilter,
      }),
    });
  };

  // --- オンボーディング ---
  const {
    activeAccount,
    activeAccountId,
    isLoading: isAccountLoading,
  } = useAccount();
  const records = usePersistentQuery<
    NonNullable<typeof api.records.getRecords._returnType>
  >(api.records.getRecords, {
    accountId: activeAccountId || undefined,
    q: searchParams.q,
    tag: searchParams.tag,
    sort: sortParam,
    archiveStatus: searchParams.archiveStatus,
  });
  const family = useQuery(api.families.getFamilyMembers, {
    accountId: activeAccountId || undefined,
  });
  const onboarding = useOnboarding();
  const onboardingInitRef = useRef(false);
  const onboardingSearch = useSearch({ from: "/(app)/dashboard" });

  // フィルター種別ごとの件数集計
  const filterCounts = useMemo(() => {
    if (!records) return undefined;
    const total = records.length;
    const personal = records.filter((r) => r.ownerType !== "family").length;
    const shared = records.filter((r) => r.ownerType === "family").length;
    return { all: total, personal, shared };
  }, [records]);

  // 通常データ（非サンプル）が存在するか
  const hasRealRecords = useMemo(
    () =>
      records
        ? records.some(
            (r: (typeof records)[number]) =>
              !(r as { isSample?: boolean }).isSample,
          )
        : false,
    [records],
  );

  const firstSampleRecord = useMemo(
    () =>
      records?.find((r) => (r as RecordType & { isSample?: boolean }).isSample),
    [records],
  );
  const hasSamples = Boolean(firstSampleRecord);

  // 初回表示時にモーダルを表示、またはURLクエリから復帰
  useEffect(() => {
    // アカウント情報の読み込みを待機
    if (isAccountLoading || !activeAccount) return;

    if (onboardingSearch.onboarding) {
      const resumed = onboarding.resumeFromQuery(onboardingSearch.onboarding);
      if (resumed) {
        onboardingInitRef.current = true;
        return;
      }
      // ツアー起動対象外の不要なクエリパラメータは自動削除
      onboarding.clearOnboardingQuery();
    }

    // 既にオンボーディング進行中・完了済みの場合は自動起動判定をスキップ
    if (onboarding.phase !== "idle") return;

    // レコードの取得完了を待機
    if (records === undefined) return;
    if (onboardingInitRef.current) return;
    onboardingInitRef.current = true;

    // 既に通常データが存在するユーザー・家族はモーダルを出さず完了済みにマーク
    if (hasRealRecords) {
      if (onboarding.needsOnboarding) {
        onboarding.markCompleted();
      }
      return;
    }

    // データが1件もない完全新規の家族・アカウントのみ初回体験モーダルを表示
    if (onboarding.needsOnboarding && records && records.length === 0) {
      onboarding.showModal();
    }
  }, [
    isAccountLoading,
    activeAccount,
    records,
    hasRealRecords,
    onboardingSearch.onboarding,
    onboarding.phase,
    onboarding.needsOnboarding,
    onboarding.showModal,
    onboarding.markCompleted,
    onboarding.resumeFromQuery,
    onboarding.clearOnboardingQuery,
  ]);
  const viewMode = (searchParams.view || prefs.view || "card") as
    | "card"
    | "list";

  const handleViewModeChange = (newMode: "card" | "list") => {
    setDashboardPrefs({ view: newMode });
    navigate({
      search: (prev) => ({
        ...prev,
        view: newMode === "card" ? undefined : newMode, // card is default, save url space
      }),
    });
  };

  const handleSortChange = (newSort: SortParam) => {
    setDashboardPrefs({ sort: newSort });
    navigate({
      search: (prev) => ({
        ...prev,
        sort: newSort,
      }),
    });
  };

  const handleSearch = (e: SubmitEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    navigate({
      replace: true,
      search: (prev) => ({
        ...prev,
        q: trimmed || undefined,
      }),
    });
  };

  const handleTagClick = (tag: string) => {
    navigate({
      search: (prev) => ({
        ...prev,
        tag: tag === searchParams.tag ? undefined : tag, // Toggle tag
      }),
    });
  };

  // 一括操作用状態
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Clear selection when the URL filter changes, without reading its value.
  useEffect(() => {
    setSelectedIds([]);
  }, [searchParams.filter]);
  const [activeModal, setActiveModal] = useState<
    "tag" | "visibility" | "admin" | "delete" | "archive" | "unarchive" | null
  >(null);
  const [bulkTagInput, setBulkTagInput] = useState<string[]>([]);

  // 選択中レコードの情報・内訳
  const selectedRecords = useMemo(
    () => records?.filter((r) => selectedIds.includes(r._id)) ?? [],
    [records, selectedIds],
  );

  const selectedPrivateCount = useMemo(
    () => selectedRecords.filter((r) => r.ownerType === "user").length,
    [selectedRecords],
  );

  const selectedSharedCount = useMemo(
    () => selectedRecords.filter((r) => r.ownerType === "family").length,
    [selectedRecords],
  );

  // 現在のアカウントの家族内ロール判定（ファミリー管理者は全共有レコードの管理者権限を持つ）
  const currentFamilyMember = useMemo(
    () => family?.users?.find((u) => u.id === activeAccountId),
    [family?.users, activeAccountId],
  );
  const isFamilyAdmin = currentFamilyMember?.familyRole === "admin";

  // 共有解除可能なレコード（自分が管理者である家族共有レコード）
  const unshareableRecords = useMemo(
    () =>
      selectedRecords.filter((r) => {
        if (r.ownerType !== "family") return false;
        if (isFamilyAdmin) return true;
        return Boolean(
          activeAccountId && (r.admins ?? []).includes(activeAccountId),
        );
      }),
    [selectedRecords, activeAccountId, isFamilyAdmin],
  );

  // 管理者権限がないため共有解除の対象外となるレコード
  const excludedUnshareRecords = useMemo(
    () =>
      selectedRecords
        .filter((r) => {
          if (r.ownerType !== "family") return false;
          if (isFamilyAdmin) return false;
          return !(
            activeAccountId && (r.admins ?? []).includes(activeAccountId)
          );
        })
        .map((r) => ({ id: r._id, title: r.title })),
    [selectedRecords, activeAccountId, isFamilyAdmin],
  );

  // 管理権限を持つレコード（個人レコード、または自分が管理者の家族共有レコード）
  const manageableRecords = useMemo(
    () =>
      selectedRecords.filter((r) => {
        if (r.ownerType !== "family") return true;
        if (isFamilyAdmin) return true;
        return Boolean(
          activeAccountId && (r.admins ?? []).includes(activeAccountId),
        );
      }),
    [selectedRecords, activeAccountId, isFamilyAdmin],
  );

  // 管理者権限がないため一括操作（アーカイブ・復元・削除）の対象外となるレコード
  const excludedManageRecords = useMemo(
    () =>
      selectedRecords
        .filter((r) => {
          if (r.ownerType !== "family") return false;
          if (isFamilyAdmin) return false;
          return !(
            activeAccountId && (r.admins ?? []).includes(activeAccountId)
          );
        })
        .map((r) => ({ id: r._id, title: r.title })),
    [selectedRecords, activeAccountId, isFamilyAdmin],
  );

  const deleteRecordsMut = useMutation(api.records.deleteRecords);
  const bulkArchiveMut = useMutation(api.records.bulkArchiveRecords);
  const bulkUnarchiveMut = useMutation(api.records.bulkUnarchiveRecords);
  const bulkUpdateRecordsMut = useMutation(api.records.bulkUpdateRecords);
  const bulkRemoveTagsMut = useMutation(api.records.bulkRemoveTags);
  const bulkShareMut = useMutation(api.records.bulkShareRecords);
  const bulkUnshareMut = useMutation(api.records.bulkUnshareRecords);

  const handleBulkArchive = async () => {
    const targetIds = manageableRecords.map(
      (r) => r._id as Id<"serviceRecords">,
    );
    if (targetIds.length === 0) return;
    try {
      const result = await bulkArchiveMut({
        accountId: activeAccountId || undefined,
        ids: targetIds,
      });
      toast.success(`${result.count} 件のレコードをアーカイブしました`);
      setSelectedIds([]);
      setIsSelectMode(false);
      setActiveModal(null);
    } catch (_err) {
      toast.error("アーカイブに失敗しました");
    }
  };

  const handleBulkUnarchive = async () => {
    const targetIds = manageableRecords.map(
      (r) => r._id as Id<"serviceRecords">,
    );
    if (targetIds.length === 0) return;
    try {
      const result = await bulkUnarchiveMut({
        accountId: activeAccountId || undefined,
        ids: targetIds,
      });
      toast.success(`${result.count} 件のレコードの利用を再開しました`);
      setSelectedIds([]);
      setIsSelectMode(false);
      setActiveModal(null);
    } catch (_err) {
      toast.error("利用再開に失敗しました");
    }
  };

  const handleBulkDelete = async () => {
    const targetIds = manageableRecords.map(
      (r) => r._id as Id<"serviceRecords">,
    );
    if (targetIds.length === 0) return;
    try {
      await deleteRecordsMut({
        accountId: activeAccountId || undefined,
        ids: targetIds,
      });
      toast.success(`${targetIds.length} 件のレコードを削除しました`);
      setSelectedIds([]);
      setIsSelectMode(false);
      setActiveModal(null);
    } catch (_err) {
      toast.error("削除に失敗しました");
    }
  };

  const handleBulkTagAdd = async (tagsToAdd: string[]) => {
    const targetIds = manageableRecords.map(
      (r) => r._id as Id<"serviceRecords">,
    );
    if (targetIds.length === 0) {
      toast.error("管理権限のあるレコードが選択されていません");
      return;
    }

    if (tagsToAdd.length === 0) {
      toast.error("タグを入力してください");
      return;
    }

    try {
      await bulkUpdateRecordsMut({
        accountId: activeAccountId || undefined,
        ids: targetIds,
        data: { tags: tagsToAdd },
      });
      toast.success(`${targetIds.length} 件のレコードにタグを追加しました`);
      setBulkTagInput([]);
      setSelectedIds([]);
      setIsSelectMode(false);
      setActiveModal(null);
    } catch (_err) {
      toast.error("タグの追加に失敗しました");
    }
  };

  const handleBulkTagRemove = async (tagsToRemove: string[]) => {
    const targetIds = manageableRecords.map(
      (r) => r._id as Id<"serviceRecords">,
    );
    if (targetIds.length === 0) {
      toast.error("管理権限のあるレコードが選択されていません");
      return;
    }

    if (tagsToRemove.length === 0) {
      toast.error("外すタグを選択してください");
      return;
    }

    try {
      const result = await bulkRemoveTagsMut({
        accountId: activeAccountId || undefined,
        recordIds: targetIds,
        tagsToRemove,
      });
      toast.success(`${result.updatedCount} 件のレコードからタグを外しました`);
      setSelectedIds([]);
      setIsSelectMode(false);
      setActiveModal(null);
    } catch (_err) {
      toast.error("タグを外す処理に失敗しました");
    }
  };

  const handleBulkShare = async () => {
    if (selectedIds.length === 0) return;
    try {
      const result = await bulkShareMut({
        accountId: activeAccountId || undefined,
        ids: selectedIds as Id<"serviceRecords">[],
      });
      toast.success(`${result.count} 件のレコードを家族と共有しました`);
      setSelectedIds([]);
      setIsSelectMode(false);
      setActiveModal(null);
    } catch (_err: unknown) {
      toast.error("一括共有に失敗しました");
    }
  };

  const handleBulkUnshare = async () => {
    const targetIds = unshareableRecords.map(
      (r) => r._id as Id<"serviceRecords">,
    );
    if (targetIds.length === 0) {
      toast.error("共有解除可能なレコードがありません");
      return;
    }
    try {
      const result = await bulkUnshareMut({
        accountId: activeAccountId || undefined,
        ids: targetIds,
      });
      toast.success(`${result.count} 件のレコードの共有を解除しました`);
      setSelectedIds([]);
      setIsSelectMode(false);
      setActiveModal(null);
    } catch (_err: unknown) {
      toast.error("一括共有解除に失敗しました");
    }
  };

  const handleArchiveStatusChange = (status: "active" | "archived" | "all") => {
    setSelectedIds([]);
    setIsSelectMode(false);
    navigate({
      search: (prev) => ({
        ...prev,
        archiveStatus: status === "active" ? undefined : status,
      }),
    });
  };

  return (
    <div
      className={cn(
        "mx-auto max-w-5xl p-6 relative",
        sortParam === "name-asc" && "pr-8 md:pr-6",
        isSelectMode && selectedIds.length > 0 && "pb-28",
      )}
    >
      {/* オンボーディングモーダル */}
      <OnboardingModal
        isOpen={onboarding.phase === "modal"}
        isLoading={onboarding.isLoading}
        onStartTour={onboarding.startTour}
        onSkip={onboarding.skipOnboarding}
      />

      {/* ダッシュボードツアー（前半: サンプルカード紹介） */}
      <OnboardingTour
        steps={dashboardPart1Steps}
        isActive={onboarding.phase === "dashboard-tour-1"}
        onComplete={() => {
          // sampleRecordIdsRef が空（リロード後など）でも、Convexから取得したサンプルIDで確実に詳細へ遷移させる
          onboarding.onDashboardTour1Complete(firstSampleRecord?._id);
        }}
        onClose={onboarding.onTourClose}
      />

      {/* ダッシュボードツアー（後半: 新規登録・バナー案内） */}
      <OnboardingTour
        steps={dashboardPart2Steps}
        isActive={onboarding.phase === "dashboard-tour-2"}
        onComplete={onboarding.onDashboardTour2Complete}
        onClose={onboarding.onTourClose}
      />

      {/* 手動機能ツアー（サンプルデータ不要） */}
      <OnboardingTour
        steps={manualDashboardSteps}
        isActive={onboarding.phase === "manual-tour"}
        allowClose={true}
        onComplete={onboarding.onTourClose}
        onClose={onboarding.onTourClose}
      />
      {/* サンプルデータ表示中バナー */}
      <RecordListBannerSection
        hasSamples={hasSamples}
        onRestart={onboarding.restartTour}
        onPurge={onboarding.purgeSamples}
        isPurging={onboarding.isPurging}
      />

      {/* 検索・フィルターエリア */}
      <div className="mb-6 space-y-3">
        <form onSubmit={handleSearch} className="flex items-center">
          <div className="relative flex-1">
            <Search
              className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              data-tour="search-input"
              value={searchInput}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(e) => {
                setIsComposing(false);
                setSearchInput(e.currentTarget.value);
              }}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="サービス名、URL、読み仮名、タグで検索..."
              className="w-full rounded-md bg-card pl-10 pr-10 py-2.5 h-10 text-base md:text-[14px] shadow-border focus:outline-none focus:ring-2 focus:ring-orange-500/50 transition-shadow"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="検索キーワードをクリア"
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>

        {/* 1行フィルターバー: 左固定 ScopeFilterChip ｜ 右 DashboardTagCloud */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 min-w-0">
          <ScopeFilterChip
            currentFilter={currentFilter}
            onFilterChange={handleFilterChange}
            counts={filterCounts}
          />
          <div
            className="h-4 w-[1px] bg-border/60 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1" data-tour="tag-cloud">
            <Suspense fallback={<TagCloudSkeleton />}>
              <DashboardTagCloud
                activeTag={searchParams.tag}
                onTagClick={handleTagClick}
              />
            </Suspense>
          </div>
        </div>
      </div>

      {/* レコード一覧 */}
      <RecordListSection
        records={records}
        isOnboardingTour1Active={onboarding.phase === "dashboard-tour-1"}
        searchParams={searchParams}
        sortParam={sortParam}
        viewMode={viewMode}
        handleTagClick={handleTagClick}
        handleSortChange={handleSortChange}
        handleViewModeChange={handleViewModeChange}
        handleArchiveStatusChange={handleArchiveStatusChange}
        isSelectMode={isSelectMode}
        setIsSelectMode={setIsSelectMode}
        selectedIds={selectedIds}
        onToggleSelect={(id) => {
          setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
          );
        }}
        onSelectAll={(ids) => setSelectedIds(ids)}
      />

      {/* フローティング一括操作アクションバー */}
      {isSelectMode && selectedIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-card/95 backdrop-blur border border-border shadow-lg px-4 sm:px-6 py-3 sm:py-3.5 rounded-xl flex items-center justify-between gap-3 sm:gap-6 z-30 w-[92%] sm:w-[90%] max-w-2xl animate-in slide-in-from-bottom-4 duration-300">
          <div className="text-[13px] sm:text-[14px] font-semibold text-foreground whitespace-nowrap shrink-0">
            {selectedIds.length} 件選択中
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0 flex-1 justify-start py-0.5 overscroll-x-contain">
            {searchParams.archiveStatus === "archived" ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveModal("unarchive")}
                  className="rounded-md bg-amber-500/10 hover:bg-amber-500/20 px-3 py-2 h-9 text-[13px] font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  <ArchiveRestore className="h-4 w-4" />
                  利用を再開
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal("delete")}
                  className="rounded-md bg-red-500/10 hover:bg-red-500/20 px-3 py-2 h-9 text-[13px] font-medium text-red-500 flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  完全削除
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveModal("tag")}
                  className="rounded-md bg-secondary hover:bg-accent px-3 py-2 h-9 text-[13px] font-medium text-foreground flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  <Tag className="h-4 w-4 text-orange-500" />
                  タグ操作
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal("visibility")}
                  className="rounded-md bg-secondary hover:bg-accent px-3 py-2 h-9 text-[13px] font-medium text-foreground flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  <Globe className="h-4 w-4 text-blue-500" />
                  公開設定
                </button>
                {family && selectedSharedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveModal("admin")}
                    className="rounded-md bg-secondary hover:bg-accent px-3 py-2 h-9 text-[13px] font-medium text-foreground flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4 text-orange-500" />
                    管理者設定
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveModal("archive")}
                  className="rounded-md bg-amber-500/10 hover:bg-amber-500/20 px-3 py-2 h-9 text-[13px] font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  <Archive className="h-4 w-4" />
                  アーカイブ
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal("delete")}
                  className="rounded-md bg-red-500/10 hover:bg-red-500/20 px-3 py-2 h-9 text-[13px] font-medium text-red-500 flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  削除
                </button>
              </>
            )}
            <div className="w-[1px] h-6 bg-border mx-1 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                setIsSelectMode(false);
              }}
              className="rounded-md bg-card hover:bg-secondary border border-border p-2 text-muted-foreground hover:text-foreground transition shrink-0 cursor-pointer"
              title="選択解除"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* タグ一括操作モーダル */}
      {activeModal === "tag" && (
        <BulkTagModal
          bulkTagInput={bulkTagInput}
          setBulkTagInput={setBulkTagInput}
          manageableRecords={manageableRecords}
          onSubmitAdd={() => handleBulkTagAdd(bulkTagInput)}
          onSubmitRemove={handleBulkTagRemove}
          onCancel={() => {
            setActiveModal(null);
            setBulkTagInput([]);
          }}
        />
      )}

      {/* 共有設定モーダル */}
      {activeModal === "visibility" && (
        <Suspense fallback={null}>
          <BulkVisibilityModal
            isOpen={true}
            selectedCount={selectedIds.length}
            privateCount={selectedPrivateCount}
            sharedCount={selectedSharedCount}
            unshareableCount={unshareableRecords.length}
            excludedUnshareRecords={excludedUnshareRecords}
            onShare={handleBulkShare}
            onUnshare={handleBulkUnshare}
            onClose={() => setActiveModal(null)}
          />
        </Suspense>
      )}

      {/* 管理者一括設定モーダル */}
      {activeModal === "admin" && (
        <Suspense fallback={null}>
          <BulkAdminModal
            isOpen={true}
            selectedRecords={selectedRecords}
            familyMembers={family?.users || []}
            activeAccountId={activeAccountId}
            onClose={() => setActiveModal(null)}
            onSuccess={async () => {
              setActiveModal(null);
              setSelectedIds([]);
              setIsSelectMode(false);
            }}
          />
        </Suspense>
      )}

      {/* 一括アーカイブ確認モーダル */}
      {activeModal === "archive" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg animate-in fade-in duration-200">
            <h3 className="text-lg font-semibold text-foreground mb-2 flex items-center gap-2">
              <Archive className="h-5 w-5 text-amber-500" />
              レコードの一括アーカイブ
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              選択した {manageableRecords.length}{" "}
              件のレコードをアーカイブしますか？
              <br />
              利用中の一覧から非表示になりますが、アーカイブ一覧からいつでも利用を再開できます。
            </p>

            {excludedManageRecords.length > 0 && (
              <div
                data-testid="excluded-records-alert"
                className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1.5 my-3"
              >
                <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>
                    管理者権限がないため対象外（
                    {excludedManageRecords.length} 件）
                  </span>
                </div>
                <p className="text-muted-foreground">
                  以下のレコードはあなたが管理者ではないため、アーカイブの対象外です:
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-foreground max-h-24 overflow-y-auto pl-1 font-medium">
                  {excludedManageRecords.map((r) => (
                    <li key={r.id} className="truncate">
                      {r.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 mt-6">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="w-full sm:w-auto rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent transition cursor-pointer text-center"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleBulkArchive}
                disabled={manageableRecords.length === 0}
                className="w-full sm:w-auto rounded-md bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500 px-4 py-2 text-sm font-medium text-white transition cursor-pointer text-center disabled:opacity-50"
              >
                アーカイブする
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 一括アーカイブ解除確認モーダル */}
      {activeModal === "unarchive" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg animate-in fade-in duration-200">
            <h3 className="text-lg font-semibold text-foreground mb-2 flex items-center gap-2">
              <ArchiveRestore className="h-5 w-5 text-amber-500" />
              利用を再開
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              選択した {manageableRecords.length}{" "}
              件のレコードの利用を再開しますか？
              <br />
              利用中の一覧に再度表示されるようになります。
            </p>

            {excludedManageRecords.length > 0 && (
              <div
                data-testid="excluded-records-alert"
                className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1.5 my-3"
              >
                <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>
                    管理者権限がないため対象外（
                    {excludedManageRecords.length} 件）
                  </span>
                </div>
                <p className="text-muted-foreground">
                  以下のレコードはあなたが管理者ではないため、利用再開の対象外です:
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-foreground max-h-24 overflow-y-auto pl-1 font-medium">
                  {excludedManageRecords.map((r) => (
                    <li key={r.id} className="truncate">
                      {r.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 mt-6">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="w-full sm:w-auto rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent transition cursor-pointer text-center"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleBulkUnarchive}
                disabled={manageableRecords.length === 0}
                className="w-full sm:w-auto rounded-md bg-amber-600 hover:bg-amber-700 px-4 py-2 text-sm font-medium text-white transition cursor-pointer text-center disabled:opacity-50"
              >
                利用を再開する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 削除確認モーダル */}
      {activeModal === "delete" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg animate-in fade-in duration-200">
            <h3 className="text-lg font-semibold text-red-500 mb-2">
              レコードの一括削除
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              選択した {manageableRecords.length} 件のレコードを削除しますか？
              <br />
              この操作は取り消すことができません。
            </p>

            {excludedManageRecords.length > 0 && (
              <div
                data-testid="excluded-records-alert"
                className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1.5 my-3"
              >
                <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>
                    管理者権限がないため対象外（
                    {excludedManageRecords.length} 件）
                  </span>
                </div>
                <p className="text-muted-foreground">
                  以下のレコードはあなたが管理者ではないため、削除の対象外です:
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-foreground max-h-24 overflow-y-auto pl-1 font-medium">
                  {excludedManageRecords.map((r) => (
                    <li key={r.id} className="truncate">
                      {r.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 mt-6">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="w-full sm:w-auto rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent transition cursor-pointer text-center"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                disabled={manageableRecords.length === 0}
                className="w-full sm:w-auto rounded-md bg-red-500 px-4 py-2 text-sm font-medium text-white hover:bg-red-600 transition cursor-pointer text-center disabled:opacity-50"
              >
                削除する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// サンプルデータ表示中バナー（レコード一覧のisSampleをチェック）
function RecordListBannerSection({
  hasSamples,
  onRestart,
  onPurge,
  isPurging,
}: {
  hasSamples: boolean;
  onRestart: () => void;
  onPurge: () => void;
  isPurging: boolean;
}) {
  if (!hasSamples) return null;

  return (
    <OnboardingBanner
      isPurging={isPurging}
      onRestartTour={onRestart}
      onPurge={onPurge}
    />
  );
}

// 一括タグ操作モーダルコンポーネント (追加 / 外す)
function BulkTagModal({
  bulkTagInput,
  setBulkTagInput,
  manageableRecords,
  onSubmitAdd,
  onSubmitRemove,
  onCancel,
}: {
  bulkTagInput: string[];
  setBulkTagInput: (tags: string[]) => void;
  manageableRecords: Array<{ tags: string[] }>;
  onSubmitAdd: () => void;
  onSubmitRemove: (tags: string[]) => void;
  onCancel: () => void;
}) {
  const { activeAccountId } = useAccount();
  const [activeTab, setActiveTab] = useState<"add" | "remove">("add");
  const [selectedTagsToRemove, setSelectedTagsToRemove] = useState<string[]>(
    [],
  );

  const availableTags =
    usePersistentQuery<string[]>(api.records.getAvailableTags, {
      accountId: activeAccountId || undefined,
    }) || [];

  // 選択中レコードに付与されているタグの一覧（使用件数付き）
  const existingTagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of manageableRecords) {
      for (const tag of record.tags) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag, "ja"));
  }, [manageableRecords]);

  const toggleTagToRemove = (tag: string) => {
    setSelectedTagsToRemove((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg animate-in fade-in duration-200">
        <div className="flex border-b border-border mb-4">
          <button
            type="button"
            onClick={() => setActiveTab("add")}
            className={`pb-2 px-4 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === "add"
                ? "border-orange-500 text-orange-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            追加
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("remove")}
            className={`pb-2 px-4 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === "remove"
                ? "border-orange-500 text-orange-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            外す
          </button>
        </div>

        {activeTab === "add" ? (
          <>
            <h3 className="text-lg font-semibold mb-2">
              選択したレコードにタグを追加
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              追加したいタグを入力してください。既存のタグにマージされます。
            </p>
            <div className="mb-6">
              <TagInput
                value={bulkTagInput}
                onChange={setBulkTagInput}
                availableTags={availableTags}
                placeholder="タグを入力 (Enterで確定)..."
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3">
              <button
                type="button"
                onClick={onCancel}
                className="w-full sm:w-auto rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent transition cursor-pointer text-center"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={onSubmitAdd}
                className="w-full sm:w-auto rounded-md bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600 transition cursor-pointer text-center"
              >
                追加
              </button>
            </div>
          </>
        ) : (
          <>
            <h3 className="text-lg font-semibold mb-2">
              選択したレコードからタグを外す
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              選択したレコードから、タグを外します。外されたタグが他のレコードで使用されていない場合は削除となります。
            </p>
            <div className="mb-6 min-h-[60px]">
              {existingTagCounts.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">
                  選択したレコードにタグは設定されていません
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-1">
                  {existingTagCounts.map(({ tag, count }) => {
                    const isSelected = selectedTagsToRemove.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTagToRemove(tag)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer border ${
                          isSelected
                            ? "bg-destructive/15 text-destructive border-destructive/40 font-semibold"
                            : "bg-secondary text-secondary-foreground border-border hover:bg-secondary/80"
                        }`}
                      >
                        <span>{tag}</span>
                        <span className="text-[10px] opacity-70">
                          ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3">
              <button
                type="button"
                onClick={onCancel}
                className="w-full sm:w-auto rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent transition cursor-pointer text-center"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => onSubmitRemove(selectedTagsToRemove)}
                disabled={selectedTagsToRemove.length === 0}
                className="w-full sm:w-auto rounded-md bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 transition cursor-pointer text-center disabled:opacity-50 disabled:cursor-not-allowed"
              >
                選択したタグを外す
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// レコード一覧コンポーネント
function RecordListSection({
  records,
  searchParams,
  sortParam,
  viewMode,
  handleTagClick,
  handleSortChange,
  handleViewModeChange,
  handleArchiveStatusChange,
  isSelectMode,
  setIsSelectMode,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  isOnboardingTour1Active,
}: {
  records: RecordType[] | undefined;
  searchParams: z.infer<typeof searchSchema>;
  sortParam: SortParam;
  viewMode: "card" | "list";
  handleTagClick: (tag: string) => void;
  handleSortChange: (newSort: SortParam) => void;
  handleViewModeChange: (newMode: "card" | "list") => void;
  isSelectMode: boolean;
  setIsSelectMode: (mode: boolean) => void;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onSelectAll: (ids: string[]) => void;
  handleArchiveStatusChange: (status: "active" | "archived" | "all") => void;
  isOnboardingTour1Active?: boolean;
}) {
  const currentFilter = (searchParams.filter as ScopeFilterType) || "all";

  const filteredRecords = useMemo(() => {
    if (!records) return records;
    if (currentFilter === "personal") {
      return records.filter((r) => r.ownerType !== "family");
    }
    if (currentFilter === "shared") {
      return records.filter((r) => r.ownerType === "family");
    }
    return records;
  }, [records, currentFilter]);

  const firstSampleRecordId = useMemo(
    () =>
      filteredRecords?.find(
        (r) => (r as RecordType & { isSample?: boolean }).isSample,
      )?._id,
    [filteredRecords],
  );

  const groupedRecords = useMemo(() => {
    return groupRecordsByIndex(filteredRecords || []);
  }, [filteredRecords]);

  const availableGroups = useMemo(() => {
    return groupedRecords.map((g) => g.groupKey);
  }, [groupedRecords]);

  if (records === undefined || filteredRecords === undefined) {
    return <RecordListSkeleton />;
  }

  const isNormalList =
    !searchParams.q?.trim() &&
    !searchParams.tag &&
    (!searchParams.filter || searchParams.filter === "all");

  const isInitialEmpty =
    isNormalList &&
    (!searchParams.archiveStatus || searchParams.archiveStatus === "active") &&
    records.length === 0;

  return (
    <>
      {searchParams.archiveStatus === "archived" && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 mb-4">
          <Archive className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            アーカイブされたレコードを表示しています（利用中の一覧からは非表示になります）
          </span>
        </div>
      )}

      {/* ツールバー（フィルター時も常に表示され、ステータス変更が可能） */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isSelectMode ? (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={
                  filteredRecords.length > 0 &&
                  selectedIds.length === filteredRecords.length
                }
                onChange={(e) => {
                  if (e.target.checked) {
                    onSelectAll(filteredRecords.map((r) => r._id));
                  } else {
                    onSelectAll([]);
                  }
                }}
                className="rounded border-border text-orange-500 focus:ring-orange-500 h-4 w-4 cursor-pointer"
              />
              <span className="text-[13px] font-medium text-muted-foreground">
                すべて選択
              </span>
            </label>
          ) : (
            <div className="flex items-center gap-2.5">
              <div
                className="text-[14px] text-muted-foreground font-medium tracking-geist-ui"
                data-testid="record-count"
              >
                {filteredRecords.length} 件のレコード
              </div>
              {Boolean(
                searchParams.q?.trim() ||
                  searchParams.tag ||
                  (searchParams.filter && searchParams.filter !== "all") ||
                  (searchParams.archiveStatus &&
                    searchParams.archiveStatus !== "active"),
              ) && (
                <Link
                  to="/settings/bulk"
                  search={{
                    q: searchParams.q?.trim() || undefined,
                    tag: searchParams.tag || undefined,
                    scope: currentFilter,
                    archiveStatus: searchParams.archiveStatus || "active",
                  }}
                  className="hidden sm:inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-orange-600 transition-colors cursor-pointer"
                  title="現在の絞り込み条件を引き継いでCSV出力します"
                >
                  <FileSpreadsheet className="h-3 w-3 text-orange-500" />
                  <span>この条件でCSV出力</span>
                </Link>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2.5 w-full sm:w-auto overflow-x-auto no-scrollbar">
          <button
            type="button"
            disabled={filteredRecords.length === 0}
            onClick={() => {
              onSelectAll([]);
              setIsSelectMode(!isSelectMode);
            }}
            className={`rounded-md border px-2 sm:px-3 py-1.5 h-8 text-[11px] sm:text-[12px] font-medium transition flex items-center justify-center shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
              isSelectMode
                ? "bg-orange-500 border-orange-500 text-white hover:bg-orange-600 shadow-sm"
                : "bg-card border-border/50 text-foreground hover:bg-accent"
            }`}
          >
            {isSelectMode ? "選択終了" : "一括操作"}
          </button>
          <select
            value={
              sortParam === "updatedAt-desc"
                ? "date-desc"
                : sortParam === "updatedAt-asc"
                  ? "date-asc"
                  : sortParam
            }
            onChange={(e) => handleSortChange(e.target.value as SortParam)}
            aria-label="並び替え"
            className="rounded-md border border-border/50 bg-card px-1.5 sm:px-2 py-1.5 h-8 text-[11px] sm:text-[12px] font-medium text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-orange-500/50 shrink-0"
          >
            <option value="date-desc">新着順</option>
            <option value="date-asc">古い順</option>
            <option value="name-asc">名前順</option>
            <option value="url-asc">URL順</option>
            <option value="url-desc">URL降順</option>
          </select>
          <select
            value={searchParams.archiveStatus ?? "active"}
            onChange={(e) => {
              const val = e.target.value as "active" | "archived" | "all";
              handleArchiveStatusChange(val);
            }}
            aria-label="表示ステータス"
            className="rounded-md border border-border/50 bg-card px-1.5 sm:px-2 py-1.5 h-8 text-[11px] sm:text-[12px] font-medium text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-orange-500/50 shrink-0"
          >
            <option value="active">利用中</option>
            <option value="archived">アーカイブ</option>
            <option value="all">すべて</option>
          </select>
          <div className="flex items-center rounded-md border border-border/50 bg-card shadow-sm h-8 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => handleViewModeChange("card")}
              className={`p-1.5 transition-colors ${viewMode === "card" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
              title="カード表示"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleViewModeChange("list")}
              className={`p-1.5 transition-colors ${viewMode === "list" ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
              title="リスト表示"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {filteredRecords.length === 0 ? (
        isInitialEmpty ? (
          <DashboardEmptyState />
        ) : searchParams.archiveStatus === "archived" ? (
          <div className="rounded-xl border border-dashed border-border p-12 text-center my-6">
            <Archive className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
            <h3 className="text-sm font-semibold text-foreground mb-1">
              アーカイブされたレコードはありません
            </h3>
            <p className="text-xs text-muted-foreground mb-4">
              レコード詳細からいつでもレコードをアーカイブできます。
            </p>
            <button
              type="button"
              onClick={() => handleArchiveStatusChange("active")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition cursor-pointer"
            >
              利用中のレコードを表示
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-12 text-center my-6">
            <Search className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
            <h3 className="text-sm font-semibold text-foreground mb-1">
              一致するレコードが見つかりません
            </h3>
            <p className="text-xs text-muted-foreground mb-4">
              検索条件やフィルターを変更してお試しください。
            </p>
            {(searchParams.archiveStatus ?? "active") === "active" && (
              <button
                type="button"
                onClick={() => handleArchiveStatusChange("all")}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition cursor-pointer"
              >
                すべてのレコードを表示
              </button>
            )}
          </div>
        )
      ) : sortParam === "name-asc" ? (
        <>
          <IndexScrollBar
            availableGroups={availableGroups}
            className="mt-9 md:mt-4"
          />
          {isNormalList && !isSelectMode && (
            <div className="mb-4">
              {viewMode === "card" ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
                  <AddRecordCard />
                </div>
              ) : (
                <AddRecordListItem />
              )}
            </div>
          )}
          <div className="space-y-6">
            {groupedRecords.map(({ groupKey, items }) => (
              <div
                key={groupKey}
                id={`index-group-${groupKey}`}
                className="scroll-mt-16"
              >
                <div className="sticky top-14 z-10 bg-background/90 backdrop-blur py-1.5 px-3 mb-3 border-b border-border/40 text-xs font-bold text-orange-500 tracking-wider flex items-center gap-2 rounded-md">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-orange-500/10 text-orange-500 text-[11px]">
                    {groupKey}
                  </span>
                  <span className="text-[10px] font-normal text-muted-foreground ml-auto">
                    {items.length}件
                  </span>
                </div>
                <div
                  className={
                    viewMode === "card"
                      ? "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6"
                      : "flex flex-col gap-3"
                  }
                >
                  {items.map((record) =>
                    viewMode === "card" ? (
                      <ServiceCard
                        key={record._id}
                        record={record}
                        onTagClick={handleTagClick}
                        isSelectMode={isSelectMode}
                        isSelected={selectedIds.includes(record._id)}
                        onToggleSelect={() => onToggleSelect(record._id)}
                        isOnboardingTour1Active={isOnboardingTour1Active}
                        dataTour={
                          record._id === firstSampleRecordId
                            ? "sample-record"
                            : undefined
                        }
                      />
                    ) : (
                      <ServiceListItem
                        key={record._id}
                        record={record}
                        onTagClick={handleTagClick}
                        isSelectMode={isSelectMode}
                        isSelected={selectedIds.includes(record._id)}
                        onToggleSelect={() => onToggleSelect(record._id)}
                        isOnboardingTour1Active={isOnboardingTour1Active}
                        dataTour={
                          record._id === firstSampleRecordId
                            ? "sample-record"
                            : undefined
                        }
                      />
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div
          className={
            viewMode === "card"
              ? "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6"
              : "flex flex-col gap-3"
          }
        >
          {isNormalList &&
            !isSelectMode &&
            (viewMode === "card" ? <AddRecordCard /> : <AddRecordListItem />)}
          {filteredRecords.map((record) =>
            viewMode === "card" ? (
              <ServiceCard
                key={record._id}
                record={record}
                onTagClick={handleTagClick}
                isSelectMode={isSelectMode}
                isSelected={selectedIds.includes(record._id)}
                onToggleSelect={() => onToggleSelect(record._id)}
                isOnboardingTour1Active={isOnboardingTour1Active}
                dataTour={
                  record._id === firstSampleRecordId
                    ? "sample-record"
                    : undefined
                }
              />
            ) : (
              <ServiceListItem
                key={record._id}
                record={record}
                onTagClick={handleTagClick}
                isSelectMode={isSelectMode}
                isSelected={selectedIds.includes(record._id)}
                onToggleSelect={() => onToggleSelect(record._id)}
                isOnboardingTour1Active={isOnboardingTour1Active}
                dataTour={
                  record._id === firstSampleRecordId
                    ? "sample-record"
                    : undefined
                }
              />
            ),
          )}
        </div>
      )}
    </>
  );
}

type RecordType = NonNullable<
  (typeof api.records.getRecords)["_returnType"]
>[number];

// リスト表示用コンポーネント
function ServiceListItem({
  record,
  onTagClick,
  isSelectMode,
  isSelected,
  onToggleSelect,
  dataTour,
  isOnboardingTour1Active,
}: {
  record: RecordType;
  onTagClick: (tag: string) => void;
  isSelectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  dataTour?: string;
  isOnboardingTour1Active?: boolean;
}) {
  const isShared = record.ownerType === "family";
  return (
    <Link
      to="/records/$id"
      params={{ id: record._id }}
      search={
        dataTour === "sample-record" && isOnboardingTour1Active
          ? { onboarding: "detail" }
          : undefined
      }
      {...(dataTour ? { "data-tour": dataTour } : {})}
      onClick={(e) => {
        if (isSelectMode && onToggleSelect) {
          e.preventDefault();
          e.stopPropagation();
          onToggleSelect();
        }
      }}
      className={`group flex flex-col sm:flex-row sm:items-center justify-between gap-0 overflow-hidden rounded-lg bg-card p-4 shadow-card transition-shadow hover:shadow-card-hover border block ${
        isSelected
          ? "border-orange-500 ring-2 ring-orange-500/20"
          : "border-border/50"
      }`}
    >
      <div className="flex items-center gap-3 overflow-hidden flex-1 w-full min-w-0">
        {isSelectMode && onToggleSelect && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleSelect();
            }}
            className="flex items-center justify-center shrink-0 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={isSelected}
              readOnly
              className="rounded border-border text-orange-500 focus:ring-orange-500 h-4 w-4 cursor-pointer"
            />
          </button>
        )}
        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-border/50 bg-muted">
          <RecordThumbnail
            icon={record.icon}
            ogpImage={record.ogpImage}
            title={record.title}
            size="list"
          />
        </div>
        <div className="flex flex-col gap-1 overflow-hidden flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[16px] font-semibold text-foreground truncate tracking-geist-ui group-hover:text-orange-500 transition-colors">
              {record.title}
            </span>
            <span
              className={`inline-flex items-center gap-1 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                isShared
                  ? "bg-blue-100/60 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 border-blue-500/20"
                  : "bg-emerald-100/70 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-500/20"
              }`}
            >
              {isShared ? (
                <>
                  <Users className="h-3 w-3" aria-hidden="true" />
                  <span>共有中</span>
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>自分のみ</span>
                </>
              )}
            </span>
            {record.isArchived && (
              <span
                data-testid="archive-badge"
                className="inline-flex items-center gap-1 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium border bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20"
              >
                <Archive className="h-3 w-3" aria-hidden="true" />
                <span>アーカイブ</span>
              </span>
            )}
          </div>
          {record.url && (
            <span className="text-[12px] text-muted-foreground truncate">
              {record.url}
            </span>
          )}
          {(() => {
            const loginIds = record.credentials
              .map((c) => c.loginId)
              .filter(Boolean);
            if (loginIds.length === 0) return null;
            return (
              <div className="flex items-center gap-1.5 overflow-hidden">
                <span className="text-[12px] font-mono text-muted-foreground truncate">
                  {loginIds[0]}
                </span>
                {loginIds.length > 1 && (
                  <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    +{loginIds.length - 1} ID(s)
                  </span>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {record.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 shrink-0 sm:justify-end mt-2 sm:mt-0">
          {record.tags.map((t) => (
            <button
              type="button"
              key={t}
              onClick={(e) => {
                e.preventDefault();
                onTagClick(t);
              }}
              className="rounded-full bg-background border border-border/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground shadow-sm hover:bg-orange-500 hover:text-white hover:border-orange-500 transition-colors relative z-10 cursor-pointer"
            >
              #{t}
            </button>
          ))}
        </div>
      )}
    </Link>
  );
}

// カードコンポーネント (UIパーツ)
function ServiceCard({
  record,
  onTagClick,
  isSelectMode,
  isSelected,
  onToggleSelect,
  dataTour,
  isOnboardingTour1Active,
}: {
  record: RecordType;
  onTagClick: (tag: string) => void;
  isSelectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  dataTour?: string;
  isOnboardingTour1Active?: boolean;
}) {
  return (
    <Link
      to="/records/$id"
      params={{ id: record._id }}
      search={
        dataTour === "sample-record" && isOnboardingTour1Active
          ? { onboarding: "detail" }
          : undefined
      }
      onClick={(e) => {
        if (isSelectMode && onToggleSelect) {
          e.preventDefault();
          e.stopPropagation();
          onToggleSelect();
        }
      }}
      {...(dataTour ? { "data-tour": dataTour } : {})}
      className={`group relative flex flex-row md:flex-col overflow-hidden rounded-lg bg-card shadow-card transition-shadow hover:shadow-card-hover block border ${
        isSelected
          ? "border-orange-500 ring-2 ring-orange-500/20"
          : "border-border/50"
      }`}
    >
      {/* 選択チェックボックス */}
      {isSelectMode && onToggleSelect && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleSelect();
          }}
          className="absolute top-3 left-3 z-10 flex items-center justify-center rounded bg-card p-1.5 border border-border shadow-sm cursor-pointer"
        >
          <input
            type="checkbox"
            checked={isSelected}
            readOnly
            className="rounded border-border text-orange-500 focus:ring-orange-500 h-4 w-4 cursor-pointer"
          />
        </button>
      )}

      {/* OGP画像・アイコンエリア */}
      <div className="block aspect-square w-28 shrink-0 md:aspect-video md:w-full bg-muted object-cover overflow-hidden">
        <RecordThumbnail
          icon={record.icon}
          ogpImage={record.ogpImage}
          title={record.title}
          size="card"
        />
      </div>

      {/* コンテンツエリア */}
      <div className="flex flex-1 flex-col justify-center p-3 md:p-4 overflow-hidden">
        <div className="mb-1 md:mb-2 flex items-start justify-between gap-2">
          <span className="text-[16px] md:text-[18px] font-semibold text-foreground line-clamp-2 md:line-clamp-1 tracking-geist-ui group-hover:text-orange-500 transition-colors">
            {record.title}
          </span>
          {/* 所有設定バッジ */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] md:text-xs font-medium border ${
                record.ownerType === "family"
                  ? "bg-blue-100/60 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 border-blue-500/20"
                  : "bg-emerald-100/70 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-500/20"
              }`}
            >
              {record.ownerType === "family" ? (
                <>
                  <Users className="h-3 w-3" aria-hidden="true" />
                  <span>共有中</span>
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>自分のみ</span>
                </>
              )}
            </span>
            {record.isArchived && (
              <span
                data-testid="archive-badge"
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] md:text-xs font-medium border bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20"
              >
                <Archive className="h-3 w-3" aria-hidden="true" />
                <span>アーカイブ</span>
              </span>
            )}
          </div>
        </div>

        {/* ログインID表示 */}
        {(() => {
          const loginIds = record.credentials
            .map((c) => c.loginId)
            .filter(Boolean);
          if (loginIds.length === 0) return null;
          return (
            <div className="mb-1 md:mb-2 flex items-center gap-1.5 overflow-hidden">
              <span className="text-[11px] md:text-[12px] font-mono text-muted-foreground truncate">
                {loginIds[0]}
              </span>
              {loginIds.length > 1 && (
                <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  +{loginIds.length - 1} ID(s)
                </span>
              )}
            </div>
          );
        })()}

        {/* タグ表示 */}
        <div className="mb-0 md:mb-4 flex flex-wrap gap-1">
          {record.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onTagClick(tag);
              }}
              className="relative z-10 cursor-pointer rounded-full bg-secondary px-2 py-0.5 text-[10px] md:text-[12px] text-muted-foreground hover:bg-accent transition"
            >
              #{tag}
            </button>
          ))}
        </div>

        {/* 詳細リンク (モバイルでは高さを節約するため非表示) */}
        <span className="mt-auto hidden w-full rounded-md bg-card py-1.5 text-center text-[14px] font-medium text-foreground shadow-border transition group-hover:bg-accent md:block">
          詳細を見る
        </span>
      </div>
    </Link>
  );
}

// 新規追加用インラインプレースホルダー（カード表示用）
function AddRecordCard() {
  return (
    <Link
      to="/records/new"
      className="group relative flex flex-col items-center justify-center min-h-[140px] md:min-h-[160px] rounded-lg border-2 border-dashed border-border/80 bg-muted/20 p-6 text-center shadow-xs transition hover:border-orange-500 hover:bg-orange-500/5 cursor-pointer block"
      aria-label="新しいサービスを追加"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-500/10 text-orange-500 mb-2 group-hover:scale-110 transition-transform">
        <Plus className="h-5 w-5" />
      </div>
      <span className="text-[14px] font-semibold text-foreground group-hover:text-orange-500 transition-colors">
        新しいサービスを追加
      </span>
      <span className="text-[12px] text-muted-foreground mt-0.5">
        パスワードヒントを登録
      </span>
    </Link>
  );
}

// 新規追加用インラインプレースホルダー（リスト表示用）
function AddRecordListItem() {
  return (
    <Link
      to="/records/new"
      className="group flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border/80 bg-muted/20 p-3.5 text-center transition hover:border-orange-500 hover:bg-orange-500/5 cursor-pointer block"
      aria-label="新しいサービスを追加"
    >
      <Plus className="h-4 w-4 text-orange-500" />
      <span className="text-[13px] font-medium text-foreground group-hover:text-orange-500 transition-colors">
        新しいサービスを追加
      </span>
    </Link>
  );
}
