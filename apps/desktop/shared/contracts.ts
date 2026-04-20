export type AnalysisStatus = "success" | "queued" | "processing" | "failed";
export type PlatformId = "douyin" | "bilibili" | "xiaohongshu";
export type PlatformStatus = "connected" | "disconnected" | "expired" | "coming-soon";
export type SyncMode = "by_date";
export type VideoAnalysisPreset = "default" | "fast" | "quality";
export type VideoType = "opinion" | "demo" | "screencast" | "unboxing" | "montage";

export interface ReanalyzeContentOptions {
  preset?: VideoAnalysisPreset;
  includeScreenshots?: boolean;
  exportMarkdown?: boolean;
}

export interface VideoStep {
  title: string;
  description: string;
  timestampMs: number;
}

export interface VideoScreenshot {
  id: string;
  timestampMs: number;
  imagePath: string;
  visibleText: string;
  description: string;
  frameType: string;
  importanceScore: number;
}

export interface DeepAnalysisResult {
  videoType: VideoType;
  topicCategory: string;
  summaryShort: string;
  summaryDetailed: string;
  keyPoints: string[];
  valueSummary: string;
  recommendedToReview: boolean;
  recommendedReason: string;
  keywords: string[];
  suggestedTags: string[];
  steps: VideoStep[];
  keyScreenshots: VideoScreenshot[];
}

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
}

export interface AppSession {
  isLoggedIn: boolean;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  lastLoginAt: string | null;
  accountName: string | null;
}

export type LoginStatus = AppSession;

export interface PlatformConnection {
  id: string;
  platform: PlatformId;
  label: string;
  status: PlatformStatus;
  accountName: string | null;
  description: string;
  lastAuthorizedAt: string | null;
  lastSyncAt: string | null;
  isComingSoon: boolean;
  canConnect: boolean;
  canSync: boolean;
  canDisconnect: boolean;
  authMode?: "oauth" | "browser-session";
  authFilePath?: string;
  platformUserId?: string;
  accountAvatarUrl?: string;
  storageStatePath?: string;
}

export interface PlatformFolder {
  id: string;
  platform: PlatformId;
  name: string;
  source: "platform" | "content";
  itemCount: number;
}

export interface ContentInsight {
  id: string;
  platform: PlatformId;
  sourcePlatform: PlatformId;
  contentType: "video";
  title: string;
  authorName: string;
  authorId?: string;
  sourceUrl: string;
  videoUrl: string;
  coverUrl?: string;
  favoriteDate: string;
  favoriteTime: string;
  favoritedAt: string;
  syncedAt?: string;
  durationMinutes: number;
  topicCategory: string;
  keywords: string[];
  suggestedTags: string[];
  recommendedToReview: boolean;
  recommendedReason: string;
  analysisStatus: AnalysisStatus;
  transcriptSource?: string;
  summaryShort: string;
  summaryDetailed: string;
  keyPoints: string[];
  valueSummary: string;
  transcript: string;
  rawTranscript?: string;
  videoType?: VideoType;
  steps?: VideoStep[];
  keyScreenshots?: VideoScreenshot[];
  markdownExportPath?: string;
  deepAnalysisAvailable?: boolean;
  userNote: string;
  analysisError?: string;
  platformExtra?: Record<string, string | number | boolean | null>;
}

export type VideoInsight = ContentInsight;

export interface SyncRecord {
  id: string;
  platform: PlatformId;
  platformAccountId: string;
  syncMode: SyncMode;
  syncScopeValue: string;
  syncDate: string;
  totalCount: number;
  successCount: number;
  failedCount: number;
  status: "completed" | "partial" | "running";
  lastRunAt: string;
  dataSource?: "playwright" | "mock";
  errorMessage?: string;
  warningMessage?: string;
}

export interface SyncLogEntry {
  id: string;
  syncTaskId: string;
  level: "info" | "warning" | "error";
  phase: string;
  message: string;
  createdAt: string;
}

export interface SettingItem {
  key: string;
  label: string;
  value: string;
  helper: string;
}

export interface SettingsGroup {
  id: string;
  title: string;
  description: string;
  items: SettingItem[];
}

export interface ContentFilters {
  syncDate?: string;
  searchQuery?: string;
  topic?: string;
  analysisStatus?: AnalysisStatus | "all";
  reviewOnly?: boolean;
  platform?: PlatformId | "all";
  sortBy?: "latest" | "oldest" | "worth-review";
}

export type VideoFilters = ContentFilters;

export interface UpdateSettingInput {
  groupId: string;
  key: string;
  value: string;
}

export interface StartSyncInput {
  userId: string;
  platform: PlatformId;
  platformAccountId: string;
  syncMode: SyncMode;
  syncScopeValue: string;
}

export interface DesktopBridge {
  getAppInfo: () => Promise<AppInfo>;
  openExternal: (target: string) => Promise<boolean>;
  login: () => Promise<AppSession>;
  getSession: () => Promise<AppSession>;
  logout: () => Promise<AppSession>;
  listPlatforms: () => Promise<PlatformConnection[]>;
  listPlatformFolders: (platform?: PlatformId | "all") => Promise<PlatformFolder[]>;
  connectPlatform: (platform: PlatformId) => Promise<PlatformConnection>;
  disconnectPlatform: (platform: PlatformId) => Promise<PlatformConnection>;
  reauthorizePlatform: (platform: PlatformId) => Promise<PlatformConnection>;
  getPlatformStatus: (platform: PlatformId) => Promise<PlatformConnection | null>;
  startSync: (payload: StartSyncInput) => Promise<SyncRecord>;
  getTaskStatus: (taskId: string) => Promise<SyncRecord | null>;
  listHistory: () => Promise<SyncRecord[]>;
  listSyncLogs: (limit?: number) => Promise<SyncLogEntry[]>;
  listContent: (filters?: ContentFilters) => Promise<ContentInsight[]>;
  getContentDetail: (contentId: string) => Promise<ContentInsight | null>;
  reanalyzeContent: (
    contentId: string,
    options?: ReanalyzeContentOptions
  ) => Promise<ContentInsight | null>;
  exportContentMarkdown: (contentId: string) => Promise<ContentInsight | null>;
  updateContentNote: (contentId: string, note: string) => Promise<ContentInsight | null>;
  searchCards: (query: string) => Promise<ContentInsight[]>;
  getSettings: () => Promise<SettingsGroup[]>;
  setSetting: (payload: UpdateSettingInput) => Promise<SettingsGroup[]>;

  // Legacy compatibility layer
  startLogin: () => Promise<LoginStatus>;
  getLoginStatus: () => Promise<LoginStatus>;
  startSyncByDate: (syncDate: string) => Promise<SyncRecord>;
  listVideos: (filters?: VideoFilters) => Promise<VideoInsight[]>;
  getVideoDetail: (videoId: string) => Promise<VideoInsight | null>;
  reanalyzeVideo: (
    videoId: string,
    options?: ReanalyzeContentOptions
  ) => Promise<VideoInsight | null>;
  updateVideoNote: (videoId: string, note: string) => Promise<VideoInsight | null>;
}
