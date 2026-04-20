import type {
  AppSession,
  ContentFilters,
  ContentInsight,
  DeepAnalysisResult,
  DesktopBridge,
  PlatformFolder,
  PlatformConnection,
  PlatformId,
  ReanalyzeContentOptions,
  SettingsGroup,
  StartSyncInput,
  SyncRecord
} from "@shared/contracts";

function createBackendUnavailableError() {
  return new Error(
    "未检测到桌面后端连接。请使用 Electron 桌面端启动（npm run dev --workspace apps/desktop），前端已禁用本地 Mock 数据。"
  );
}

function rejectUnavailable<T>() {
  return Promise.reject(createBackendUnavailableError()) as Promise<T>;
}

const unavailableBridge: DesktopBridge = {
  getAppInfo: () => rejectUnavailable(),
  openExternal: () => rejectUnavailable(),
  login: () => rejectUnavailable(),
  getSession: () => rejectUnavailable(),
  logout: () => rejectUnavailable(),
  listPlatforms: () => rejectUnavailable(),
  listPlatformFolders: (_platform) => rejectUnavailable(),
  connectPlatform: () => rejectUnavailable(),
  disconnectPlatform: () => rejectUnavailable(),
  reauthorizePlatform: () => rejectUnavailable(),
  getPlatformStatus: () => rejectUnavailable(),
  startSync: () => rejectUnavailable(),
  getTaskStatus: () => rejectUnavailable(),
  listHistory: () => rejectUnavailable(),
  listSyncLogs: () => rejectUnavailable(),
  listContent: () => rejectUnavailable(),
  getContentDetail: () => rejectUnavailable(),
  reanalyzeContent: () => rejectUnavailable(),
  exportContentMarkdown: () => rejectUnavailable(),
  updateContentNote: () => rejectUnavailable(),
  searchCards: () => rejectUnavailable(),
  getSettings: () => rejectUnavailable(),
  setSetting: () => rejectUnavailable(),

  // Legacy compatibility layer
  startLogin: () => rejectUnavailable(),
  getLoginStatus: () => rejectUnavailable(),
  startSyncByDate: () => rejectUnavailable(),
  listVideos: () => rejectUnavailable(),
  getVideoDetail: () => rejectUnavailable(),
  reanalyzeVideo: () => rejectUnavailable(),
  updateVideoNote: () => rejectUnavailable()
};

if (!window.cangzhi) {
  // Give a visible signal in DevTools when renderer runs without preload.
  console.error(createBackendUnavailableError());
}

export const desktopClient: DesktopBridge = window.cangzhi ?? unavailableBridge;

export type {
  AppSession,
  ContentFilters,
  ContentInsight,
  DeepAnalysisResult,
  PlatformFolder,
  PlatformConnection,
  ReanalyzeContentOptions,
  SettingsGroup,
  StartSyncInput,
  SyncRecord
};
