import { contextBridge, ipcRenderer } from "electron";
import type { DesktopBridge } from "../../shared/contracts";

const bridge: DesktopBridge = {
  getAppInfo: () => ipcRenderer.invoke("app:get-info") as Promise<{
    name: string;
    version: string;
    platform: string;
  }>,
  openExternal: (target: string) =>
    ipcRenderer.invoke("app:open-external", target) as Promise<boolean>,
  login: () => ipcRenderer.invoke("app-auth/login"),
  getSession: () => ipcRenderer.invoke("app-auth/get-session"),
  logout: () => ipcRenderer.invoke("app-auth/logout"),
  listPlatforms: () => ipcRenderer.invoke("platforms/list"),
  listPlatformFolders: (platform) => ipcRenderer.invoke("platforms/list-folders", platform),
  connectPlatform: (platform) => ipcRenderer.invoke("platforms/connect", platform),
  disconnectPlatform: (platform) => ipcRenderer.invoke("platforms/disconnect", platform),
  reauthorizePlatform: (platform) => ipcRenderer.invoke("platforms/reauthorize", platform),
  getPlatformStatus: (platform) => ipcRenderer.invoke("platforms/get-status", platform),
  startSync: (payload) => ipcRenderer.invoke("sync:start", payload),
  getTaskStatus: (taskId: string) => ipcRenderer.invoke("sync:get-task-status", taskId),
  listHistory: () => ipcRenderer.invoke("sync:list-history"),
  listSyncLogs: (limit?: number) => ipcRenderer.invoke("sync:list-logs", limit),
  listContent: (filters) => ipcRenderer.invoke("content/list", filters),
  getContentDetail: (contentId: string) => ipcRenderer.invoke("content/detail", contentId),
  reanalyzeContent: (contentId: string, options) =>
    ipcRenderer.invoke("content/reanalyze", contentId, options),
  exportContentMarkdown: (contentId: string) =>
    ipcRenderer.invoke("content/export-markdown", contentId),
  updateContentNote: (contentId: string, note: string) =>
    ipcRenderer.invoke("content/update-note", contentId, note),
  searchCards: (query: string) => ipcRenderer.invoke("search:cards", query),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setSetting: (payload) => ipcRenderer.invoke("settings:set", payload),

  // Legacy compatibility layer
  startLogin: () => ipcRenderer.invoke("app-auth/login"),
  getLoginStatus: () => ipcRenderer.invoke("app-auth/get-session"),
  startSyncByDate: (syncDate: string) =>
    ipcRenderer.invoke("sync:start", {
      userId: "local-user",
      platform: "douyin",
      platformAccountId: "douyin-main",
      syncMode: "by_date",
      syncScopeValue: syncDate
    }),
  listVideos: (filters) => ipcRenderer.invoke("content/list", filters),
  getVideoDetail: (videoId: string) => ipcRenderer.invoke("content/detail", videoId),
  reanalyzeVideo: (videoId: string, options) =>
    ipcRenderer.invoke("content/reanalyze", videoId, options),
  updateVideoNote: (videoId: string, note: string) =>
    ipcRenderer.invoke("content/update-note", videoId, note)
};

contextBridge.exposeInMainWorld("cangzhi", bridge);
