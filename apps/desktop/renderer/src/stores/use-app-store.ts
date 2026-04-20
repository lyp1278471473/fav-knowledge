import { create } from "zustand";
import { normalizeCalendarDate } from "@shared/date-utils";
import { desktopClient } from "@/lib/desktop-client";
import type {
  AnalysisStatus,
  AppSession,
  ContentInsight,
  PlatformFolder,
  PlatformConnection,
  PlatformId,
  ReanalyzeContentOptions,
  SettingsGroup,
  StartSyncInput,
  SyncLogEntry,
  SyncRecord,
  UpdateSettingInput
} from "@/lib/types";

type AnalysisFilter = AnalysisStatus | "all";

interface AppState {
  selectedDate: string;
  selectedPlatform: PlatformId;
  platformView: PlatformId | "all";
  searchQuery: string;
  topicFilter: string;
  analysisFilter: AnalysisFilter;
  reviewOnly: boolean;
  sortBy: "latest" | "oldest";
  selectedContentId: string;
  content: ContentInsight[];
  syncRecords: SyncRecord[];
  syncLogs: SyncLogEntry[];
  settingsGroups: SettingsGroup[];
  session: AppSession | null;
  platforms: PlatformConnection[];
  platformFolders: PlatformFolder[];
  isInitializing: boolean;
  isLoggingIn: boolean;
  isSyncing: boolean;
  analyzingContentIds: string[];
  exportingContentIds: string[];
  platformActionId: string | null;
  errorMessage: string | null;
  initialize: () => Promise<void>;
  loadContent: (syncDate?: string) => Promise<void>;
  refreshSyncRecords: () => Promise<void>;
  refreshSyncLogs: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshPlatforms: () => Promise<void>;
  refreshPlatformFolders: () => Promise<void>;
  login: () => Promise<boolean>;
  logout: () => Promise<void>;
  connectPlatform: (platform: PlatformId) => Promise<void>;
  disconnectPlatform: (platform: PlatformId) => Promise<void>;
  reauthorizePlatform: (platform: PlatformId) => Promise<void>;
  syncByDate: (syncDate?: string) => Promise<void>;
  setSelectedDate: (value: string) => void;
  setSelectedPlatform: (value: PlatformId) => void;
  setPlatformView: (value: PlatformId | "all") => void;
  setSearchQuery: (value: string) => void;
  setTopicFilter: (value: string) => void;
  setAnalysisFilter: (value: AnalysisFilter) => void;
  setReviewOnly: (value: boolean) => void;
  setSortBy: (value: "latest" | "oldest") => void;
  selectContent: (value: string) => void;
  updateNote: (id: string, value: string) => Promise<void>;
  updateSetting: (payload: UpdateSettingInput) => Promise<void>;
  reanalyzeContent: (contentId: string, options?: ReanalyzeContentOptions) => Promise<void>;
  exportContentMarkdown: (contentId: string) => Promise<void>;
  reanalyzeIncompleteContent: () => Promise<void>;
  resetFilters: () => void;
}

function getStartupCalendarDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const defaultDate = normalizeCalendarDate(getStartupCalendarDate()) || "2026-04-18";

function toMessage(error: unknown) {
  return error instanceof Error ? error.message : "发生了未预期错误。";
}

function resolvePlatformAccountId(platforms: PlatformConnection[], platform: PlatformId) {
  return platforms.find((item) => item.platform === platform)?.id ?? `${platform}-main`;
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function hasIncompleteAnalysisContent(content: ContentInsight[]) {
  return content.some(
    (item) => item.analysisStatus === "queued" || item.analysisStatus === "processing"
  );
}

let incompleteContentWatcherJob: Promise<void> | null = null;

export const useAppStore = create<AppState>((set, get) => {
  const ensureIncompleteContentWatcher = () => {
    if (incompleteContentWatcherJob || !hasIncompleteAnalysisContent(get().content)) {
      return;
    }

    incompleteContentWatcherJob = (async () => {
      for (let attempt = 0; attempt < 600; attempt += 1) {
        await wait(2000);
        await get().loadContent();

        if (!hasIncompleteAnalysisContent(get().content)) {
          break;
        }
      }

      incompleteContentWatcherJob = null;
    })().catch((error) => {
      set({ errorMessage: toMessage(error) });
      incompleteContentWatcherJob = null;
    });
  };

  return {
    selectedDate: defaultDate,
    selectedPlatform: "douyin",
    platformView: "all",
    searchQuery: "",
    topicFilter: "全部主题",
    analysisFilter: "all",
    reviewOnly: false,
    sortBy: "latest",
    selectedContentId: "",
    content: [],
    syncRecords: [],
    syncLogs: [],
    settingsGroups: [],
    session: null,
    platforms: [],
    platformFolders: [],
    isInitializing: false,
    isLoggingIn: false,
    isSyncing: false,
    analyzingContentIds: [],
    exportingContentIds: [],
    platformActionId: null,
    errorMessage: null,
  initialize: async () => {
    set({ isInitializing: true, errorMessage: null });

    try {
      const [session, platforms, platformFolders, syncRecords, syncLogs, settingsGroups, content] = await Promise.all([
        desktopClient.getSession(),
        desktopClient.listPlatforms(),
        desktopClient.listPlatformFolders("all"),
        desktopClient.listHistory(),
        desktopClient.listSyncLogs(50),
        desktopClient.getSettings(),
        desktopClient.listContent({
          sortBy: "latest"
        })
      ]);

      set({
        session,
        platforms,
        platformFolders,
        syncRecords,
        syncLogs,
        settingsGroups,
        content,
        selectedContentId: content[0]?.id ?? "",
        isInitializing: false
      });

      ensureIncompleteContentWatcher();
    } catch (error) {
      set({
        errorMessage: toMessage(error),
        isInitializing: false
      });
    }
  },
  loadContent: async (syncDate) => {
    const { sortBy } = get();

    try {
      const [content, platformFolders] = await Promise.all([
        desktopClient.listContent({
          sortBy
        }),
        desktopClient.listPlatformFolders("all")
      ]);
      const currentSelectedId = get().selectedContentId;
      const nextSelectedId = content.some((item) => item.id === currentSelectedId)
        ? currentSelectedId
        : (content[0]?.id ?? "");

      set({
        content,
        platformFolders,
        selectedContentId: nextSelectedId,
        errorMessage: null
      });

      ensureIncompleteContentWatcher();
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  refreshSyncRecords: async () => {
    try {
      const syncRecords = await desktopClient.listHistory();
      set({ syncRecords, errorMessage: null });
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  refreshSyncLogs: async () => {
    try {
      const syncLogs = await desktopClient.listSyncLogs(80);
      set({ syncLogs, errorMessage: null });
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  refreshSettings: async () => {
    try {
      const settingsGroups = await desktopClient.getSettings();
      set({ settingsGroups, errorMessage: null });
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  refreshPlatforms: async () => {
    try {
      const platforms = await desktopClient.listPlatforms();
      set({ platforms, errorMessage: null });
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  refreshPlatformFolders: async () => {
    try {
      const platformFolders = await desktopClient.listPlatformFolders("all");
      set({ platformFolders, errorMessage: null });
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  login: async () => {
    set({ isLoggingIn: true, errorMessage: null });

    try {
      const session = await desktopClient.login();
      set({ session, errorMessage: null, isLoggingIn: false });
      return session.isLoggedIn;
    } catch (error) {
      set({ errorMessage: toMessage(error), isLoggingIn: false });
      return false;
    }
  },
  logout: async () => {
    try {
      const session = await desktopClient.logout();
      set({ session, errorMessage: null });
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  connectPlatform: async (platform) => {
    set({ platformActionId: platform, errorMessage: null });

    try {
      await desktopClient.connectPlatform(platform);
      const [platforms, platformFolders, syncLogs, settingsGroups] = await Promise.all([
        desktopClient.listPlatforms(),
        desktopClient.listPlatformFolders("all"),
        desktopClient.listSyncLogs(80),
        desktopClient.getSettings()
      ]);
      set({ platforms, platformFolders, syncLogs, settingsGroups, platformActionId: null });
    } catch (error) {
      set({ errorMessage: toMessage(error), platformActionId: null });
    }
  },
  disconnectPlatform: async (platform) => {
    set({ platformActionId: platform, errorMessage: null });

    try {
      await desktopClient.disconnectPlatform(platform);
      const [platforms, platformFolders] = await Promise.all([
        desktopClient.listPlatforms(),
        desktopClient.listPlatformFolders("all")
      ]);
      set({ platforms, platformFolders, platformActionId: null });
    } catch (error) {
      set({ errorMessage: toMessage(error), platformActionId: null });
    }
  },
  reauthorizePlatform: async (platform) => {
    set({ platformActionId: platform, errorMessage: null });

    try {
      await desktopClient.reauthorizePlatform(platform);
      const [platforms, platformFolders, syncLogs, settingsGroups] = await Promise.all([
        desktopClient.listPlatforms(),
        desktopClient.listPlatformFolders("all"),
        desktopClient.listSyncLogs(80),
        desktopClient.getSettings()
      ]);
      set({ platforms, platformFolders, syncLogs, settingsGroups, platformActionId: null });
    } catch (error) {
      set({ errorMessage: toMessage(error), platformActionId: null });
    }
  },
  syncByDate: async (syncDate) => {
    const nextDate = normalizeCalendarDate(syncDate ?? get().selectedDate) || defaultDate;
    const { selectedPlatform, session, platforms, sortBy } = get();
    const payload: StartSyncInput = {
      userId: session?.userId ?? "local-user",
      platform: selectedPlatform,
      platformAccountId: resolvePlatformAccountId(platforms, selectedPlatform),
      syncMode: "by_date",
      syncScopeValue: nextDate
    };

    set({ isSyncing: true, errorMessage: null, selectedDate: nextDate });

    try {
      const initialTask = await desktopClient.startSync(payload);
      const refreshSnapshot = async (task = initialTask) => {
        const [content, syncRecords, syncLogs, refreshedPlatforms, platformFolders, session] = await Promise.all([
          desktopClient.listContent({
            sortBy
          }),
          desktopClient.listHistory(),
          desktopClient.listSyncLogs(80),
          desktopClient.listPlatforms(),
          desktopClient.listPlatformFolders("all"),
          desktopClient.getSession()
        ]);

        set({
          content,
          syncRecords,
          syncLogs,
          platforms: refreshedPlatforms,
          platformFolders,
          session,
          selectedContentId: content[0]?.id ?? "",
          isSyncing: task.status === "running"
        });

        return task;
      };

      let currentTask = await refreshSnapshot(initialTask);

      while (currentTask.status === "running") {
        await wait(1200);
        const taskStatus = await desktopClient.getTaskStatus(currentTask.id);

        if (!taskStatus) {
          break;
        }

        currentTask = await refreshSnapshot(taskStatus);
      }

      const [content, syncRecords, syncLogs, refreshedPlatforms, platformFolders] = await Promise.all([
        desktopClient.listContent({
          sortBy
        }),
        desktopClient.listHistory(),
        desktopClient.listSyncLogs(80),
        desktopClient.listPlatforms(),
        desktopClient.listPlatformFolders("all")
      ]);

      set({
        content,
        syncRecords,
        syncLogs,
        platforms: refreshedPlatforms,
        platformFolders,
        selectedContentId: content[0]?.id ?? "",
        isSyncing: false
      });
    } catch (error) {
      set({
        errorMessage: toMessage(error),
        isSyncing: false
      });
    }
  },
  setSelectedDate: (value) =>
    set({ selectedDate: normalizeCalendarDate(value) || value.trim() }),
  setSelectedPlatform: (value) => set({ selectedPlatform: value }),
  setPlatformView: (value) => set({ platformView: value }),
  setSearchQuery: (value) => set({ searchQuery: value }),
  setTopicFilter: (value) => set({ topicFilter: value }),
  setAnalysisFilter: (value) => set({ analysisFilter: value }),
  setReviewOnly: (value) => set({ reviewOnly: value }),
  setSortBy: (value) => set({ sortBy: value }),
  selectContent: (value) => set({ selectedContentId: value }),
  updateNote: async (id, value) => {
    set((state) => ({
      content: state.content.map((item) =>
        item.id === id
          ? {
              ...item,
              userNote: value
            }
          : item
      )
    }));

    try {
      const updated = await desktopClient.updateContentNote(id, value);

      if (!updated) {
        return;
      }

      set((state) => ({
        content: state.content.map((item) => (item.id === id ? updated : item)),
        errorMessage: null
      }));
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  updateSetting: async (payload) => {
    try {
      const settingsGroups = await desktopClient.setSetting(payload);
      set({ settingsGroups, errorMessage: null });
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    }
  },
  reanalyzeContent: async (contentId, options) => {
    if (get().analyzingContentIds.includes(contentId)) {
      return;
    }

    set((state) => ({
      analyzingContentIds: [...state.analyzingContentIds, contentId],
      errorMessage: null
    }));

    try {
      const updated = await desktopClient.reanalyzeContent(contentId, options);

      if (!updated) {
        return;
      }

      const platformFolders = await desktopClient.listPlatformFolders("all");

      set((state) => ({
        content: state.content.map((item) => (item.id === contentId ? updated : item)),
        platformFolders,
        errorMessage: null
      }));
    } catch (error) {
      const refreshed = await desktopClient.getContentDetail(contentId).catch(() => null);

      set((state) => ({
        content: refreshed
          ? state.content.map((item) => (item.id === contentId ? refreshed : item))
          : state.content,
        errorMessage: toMessage(error)
      }));
    } finally {
      set((state) => ({
        analyzingContentIds: state.analyzingContentIds.filter((id) => id !== contentId)
      }));
    }
  },
  exportContentMarkdown: async (contentId) => {
    if (get().exportingContentIds.includes(contentId)) {
      return;
    }

    set((state) => ({
      exportingContentIds: [...state.exportingContentIds, contentId],
      errorMessage: null
    }));

    try {
      const updated = await desktopClient.exportContentMarkdown(contentId);

      if (!updated) {
        return;
      }

      set((state) => ({
        content: state.content.map((item) => (item.id === contentId ? updated : item)),
        errorMessage: null
      }));
    } catch (error) {
      set({ errorMessage: toMessage(error) });
    } finally {
      set((state) => ({
        exportingContentIds: state.exportingContentIds.filter((id) => id !== contentId)
      }));
    }
  },
  reanalyzeIncompleteContent: async () => {
    const candidateIds = get()
      .content.filter((item) => item.analysisStatus !== "success")
      .map((item) => item.id);

    for (const contentId of candidateIds) {
      await get().reanalyzeContent(contentId);
    }

    await get().refreshSyncLogs();
  },
  resetFilters: () =>
    set({
      searchQuery: "",
      topicFilter: "全部主题",
      analysisFilter: "all",
      reviewOnly: false,
      sortBy: "latest",
      platformView: "all"
    })
  };
});
