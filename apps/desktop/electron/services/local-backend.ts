import fs from "node:fs/promises";
import path from "node:path";
import { PrismaClient, type Prisma } from "../../generated/prisma/client";
import type {
  AppSession,
  ContentFilters,
  ContentInsight,
  DeepAnalysisResult,
  PlatformFolder,
  PlatformConnection,
  PlatformId,
  ReanalyzeContentOptions,
  SettingsGroup,
  StartSyncInput,
  SyncLogEntry,
  SyncRecord,
  UpdateSettingInput,
  VideoAnalysisPreset,
  VideoFilters,
  VideoInsight,
  VideoType
} from "../../shared/contracts";
import {
  buildCalendarDateCandidates,
  isSameCalendarDate,
  normalizeCalendarDate
} from "../../shared/date-utils";
import {
  cloneDemoPlatforms,
  cloneDemoSession,
  cloneDemoSettings,
  cloneDemoSyncRecords,
  cloneDemoVideos,
  createGeneratedVideos
} from "../../shared/mock-seed";
import { DouyinAuthService } from "./douyin-auth-service";
import { DouyinAsrService, type AsrConfig } from "./douyin-asr-service";
import {
  DouyinFavoritesScraper,
  type DouyinFavoriteItem
} from "./douyin-favorites-scraper";
import { normalizeDouyinFolderName } from "./douyin-folder-utils";
import {
  DouyinOAuthService,
  type DouyinOAuthAuthorization,
  type DouyinOAuthConfig
} from "./douyin-oauth-service";
import { LocalKnowledgeFallbackService } from "./local-knowledge-fallback-service";
import {
  OpenAiKnowledgeService,
  type KnowledgeAnalysisConfig,
  type KnowledgeAnalysisInput
} from "./openai-knowledge-service";
import { DouyinTranscriptService } from "./douyin-transcript-service";
import { withRetry } from "./retry-utils";
import { FrameSelectionService } from "./frame-selection-service";
import { MarkdownExportService } from "./markdown-export-service";
import {
  VideoAnalysisError,
  toVideoAnalysisMessage
} from "./video-analysis-errors";
import {
  VideoDeepAnalysisService,
  type VideoDeepAnalysisConfig
} from "./video-deep-analysis-service";
import { VideoFrameService } from "./video-frame-service";
import { VideoMediaCacheService } from "./video-media-cache-service";
import {
  VideoVisionService,
  type VideoFrameAnalysis,
  type VideoVisionConfig
} from "./video-vision-service";

const DEFAULT_USER_ID = "local-user";
const SETTINGS_KEYS = {
  localDbPath: "local_db_path",
  storageStatePath: "storage_state_path",
  douyinOauthClientKey: "douyin_oauth_client_key",
  douyinOauthClientSecret: "douyin_oauth_client_secret",
  douyinOauthRedirectUri: "douyin_oauth_redirect_uri",
  douyinOauthScope: "douyin_oauth_scope",
  douyinOauthAuthFilePath: "douyin_oauth_auth_file_path",
  transcriptProvider: "transcript_provider",
  transcriptApiBase: "transcript_api_base",
  transcriptApiKey: "transcript_api_key",
  transcriptModel: "transcript_model",
  analysisProvider: "analysis_provider",
  analysisApiBase: "analysis_api_base",
  analysisApiKey: "analysis_api_key",
  analysisModel: "analysis_model",
  videoAnalysisDefaultPreset: "video_analysis_default_preset",
  videoAnalysisDefaultIncludeScreenshots: "video_analysis_default_include_screenshots",
  videoAnalysisDefaultExportMarkdown: "video_analysis_default_export_markdown",
  visionProvider: "vision_provider",
  visionApiBase: "vision_api_base",
  visionApiKey: "vision_api_key",
  visionFastModel: "vision_fast_model",
  visionQualityModel: "vision_quality_model",
  videoAnalysisFastModel: "video_analysis_fast_model",
  videoAnalysisQualityModel: "video_analysis_quality_model",
  videoAnalysisFastFrameCount: "video_analysis_fast_frame_count",
  videoAnalysisQualityFrameCount: "video_analysis_quality_frame_count",
  ffmpegPath: "ffmpeg_path",
  obsidianExportDir: "obsidian_export_dir"
} as const;
const SESSION_KEYS = {
  isLoggedIn: "session_is_logged_in",
  userId: "session_user_id",
  username: "session_username",
  displayName: "session_display_name",
  avatarUrl: "session_avatar_url",
  lastLoginAt: "session_last_login_at"
} as const;
const PLATFORM_SESSION_KEYS = {
  douyinAccountName: "platform_douyin_account_name",
  douyinLastAuthorizedAt: "platform_douyin_last_authorized_at",
  douyinStorageStatePath: "platform_douyin_storage_state_path",
  douyinOauthAuthFilePath: "platform_douyin_oauth_auth_file_path",
  douyinOpenId: "platform_douyin_open_id",
  douyinAccountAvatarUrl: "platform_douyin_account_avatar_url"
} as const;
const MANAGED_PATH_SETTING_KEYS = new Set<string>([
  SETTINGS_KEYS.localDbPath,
  SETTINGS_KEYS.storageStatePath,
  SETTINGS_KEYS.douyinOauthAuthFilePath,
  SETTINGS_KEYS.obsidianExportDir,
  PLATFORM_SESSION_KEYS.douyinStorageStatePath,
  PLATFORM_SESSION_KEYS.douyinOauthAuthFilePath
]);
const DEFAULT_PLATFORM_ACCOUNT_ID = "douyin-main";
const SCRAPED_TIME_SLOTS = [
  "08:30",
  "09:45",
  "11:10",
  "13:20",
  "15:40",
  "18:05",
  "20:15",
  "21:30"
];
const GENERATED_DOUYIN_TITLE_PATTERN = /^抖音收藏视频\s+\d{4,}$/;
const UNCATEGORIZED_FOLDER_LABEL = "未归类";

interface VideoAnalysisConfig {
  defaultPreset: Exclude<VideoAnalysisPreset, "default">;
  defaultIncludeScreenshots: boolean;
  defaultExportMarkdown: boolean;
  visionProvider: string;
  visionApiBase: string;
  visionApiKey: string | null;
  visionFastModel: string;
  visionQualityModel: string;
  analysisProvider: string;
  analysisApiBase: string;
  analysisApiKey: string | null;
  analysisModel: string;
  fastFrameCount: number;
  qualityFrameCount: number;
  ffmpegPath: string;
  obsidianExportDir: string;
  requestTimeoutMs: number;
  maxVideoBytes: number;
}

interface ResolvedVideoAnalysisOptions {
  preset: Exclude<VideoAnalysisPreset, "default">;
  includeScreenshots: boolean;
  exportMarkdown: boolean;
  frameCount: number;
}

interface VideoPipelineSource {
  sourcePath: string;
  audioPath: string;
  mediaUrlUsed: string;
  frameAnalyses: VideoFrameAnalysis[];
}

function normalizeInlineText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function normalizeFolderName(value: string | null | undefined) {
  const normalizedValue = normalizeDouyinFolderName(value);

  if (!normalizedValue || normalizedValue === UNCATEGORIZED_FOLDER_LABEL) {
    return "";
  }

  return normalizedValue;

  const normalized = normalizeInlineText(value);

  if (
    !normalized ||
    normalized === "全部收藏夹" ||
    normalized === UNCATEGORIZED_FOLDER_LABEL
  ) {
    return "";
  }

  return normalized;
}

function getFolderNameFromPlatformExtra(
  platformExtra: Record<string, string | number | boolean | null> | null | undefined
) {
  const directCandidates = [
    platformExtra?.folderName,
    platformExtra?.folder_name,
    platformExtra?.collects_name,
    platformExtra?.收藏夹,
    platformExtra?.文件夹,
    platformExtra?.收藏夹名称
  ];

  for (const candidate of directCandidates) {
    const normalizedCandidate =
      typeof candidate === "string" ? normalizeFolderName(candidate) : "";

    if (normalizedCandidate) {
      return normalizedCandidate;
    }
  }

  return "";
}

function dedupeRepeatedText(value: string) {
  const normalized = normalizeInlineText(value);

  if (!normalized || normalized.length % 2 !== 0) {
    return normalized;
  }

  const midpoint = normalized.length / 2;
  return normalized.slice(0, midpoint) === normalized.slice(midpoint)
    ? normalized.slice(0, midpoint).trim()
    : normalized;
}

function trimLeadingEngagementMetric(value: string) {
  const normalized = normalizeInlineText(value);
  const matched = normalized.match(/^(\d+(?:\.\d+)?[万wW]?)(?=[A-Za-z\u4e00-\u9fa5#])/);

  if (!matched?.[1]) {
    return normalized;
  }

  const numericToken = matched[1].replace(/[万wW]/g, "");

  if (/^\d{4}$/.test(numericToken)) {
    const maybeYear = Number(numericToken);

    if (maybeYear >= 2000 && maybeYear <= 2099) {
      return normalized;
    }
  }

  return normalized.slice(matched[1].length).trim();
}

function isGeneratedDouyinTitle(value: string | null | undefined) {
  return GENERATED_DOUYIN_TITLE_PATTERN.test(normalizeInlineText(value));
}

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "发生了未知错误。";
}

function isSupportedPlatform(platform: PlatformId): platform is "douyin" {
  return platform === "douyin";
}

export class LocalBackendService {
  private readonly prisma: PrismaClient;
  private readonly dbPath: string;
  private readonly defaultStorageStatePath: string;
  private readonly defaultDouyinAuthFilePath: string;
  private readonly defaultObsidianExportDir: string;
  private readonly activeSyncJobs = new Map<string, Promise<void>>();
  private resumeIncompleteAnalysisJob: Promise<void> | null = null;
  private readonly browserAuthService = new DouyinAuthService();
  private readonly oauthService = new DouyinOAuthService();
  private readonly favoritesScraper = new DouyinFavoritesScraper();
  private readonly transcriptService = new DouyinTranscriptService();
  private readonly asrService = new DouyinAsrService();
  private readonly knowledgeService = new OpenAiKnowledgeService();
  private readonly localKnowledgeService = new LocalKnowledgeFallbackService();
  private readonly videoMediaCacheService = new VideoMediaCacheService();
  private readonly videoFrameService = new VideoFrameService();
  private readonly frameSelectionService = new FrameSelectionService();
  private readonly videoVisionService = new VideoVisionService();
  private readonly videoDeepAnalysisService = new VideoDeepAnalysisService();
  private readonly markdownExportService = new MarkdownExportService();

  constructor(
    private readonly storageRoot: string,
    private readonly runtimeRoot: string = path.resolve(storageRoot, "..")
  ) {
    this.dbPath = path.join(storageRoot, "cangzhi.sqlite");
    this.defaultStorageStatePath = path.join(storageRoot, "auth", "storage-state.json");
    this.defaultDouyinAuthFilePath = path.join(storageRoot, "auth", "douyin-oauth.json");
    this.defaultObsidianExportDir = path.join(runtimeRoot, "output", "obsidian");
    this.prisma = new PrismaClient({
      datasourceUrl: `file:${this.dbPath.replace(/\\/g, "/")}`
    });
  }

  async init() {
    await fs.mkdir(this.storageRoot, { recursive: true });
    await this.prisma.$connect();
    await this.ensureSchema();
    await this.seedBaseData();
    await this.syncManagedStorageSettings();
    await this.purgeMockData();
    await this.purgeUnreliableHistoricalSyncData();
    await this.sanitizeStoredFolderMetadata();
    this.startResumeIncompleteAnalyses();
  }

  async dispose() {
    await this.prisma.$disconnect();
  }

  private startResumeIncompleteAnalyses() {
    if (this.resumeIncompleteAnalysisJob) {
      return;
    }

    this.resumeIncompleteAnalysisJob = this.resumeIncompleteAnalyses()
      .catch((error) => {
        console.error("Failed to resume incomplete analyses on startup.", error);
      })
      .finally(() => {
        this.resumeIncompleteAnalysisJob = null;
      });
  }

  private async resumeIncompleteAnalyses() {
    const pendingVideos = await this.prisma.video.findMany({
      where: {
        card: {
          is: {
            analysisStatus: {
              in: ["queued", "processing"]
            }
          }
        }
      },
      include: {
        transcript: true,
        card: true
      },
      orderBy: [{ updatedAt: "asc" }]
    });

    if (pendingVideos.length === 0) {
      return;
    }

    const settings = await this.getSettingMap();
    const llmConfig = this.resolveLlmConfig(settings);
    const knownFoldersCache = new Map<PlatformId, string[]>();

    for (const pendingVideo of pendingVideos) {
      const latestVideo = await this.prisma.video.findUnique({
        where: { id: pendingVideo.id },
        include: {
          transcript: true,
          card: true
        }
      });

      if (!latestVideo?.card || !latestVideo.transcript) {
        continue;
      }

      if (
        latestVideo.card.analysisStatus !== "queued" &&
        latestVideo.card.analysisStatus !== "processing"
      ) {
        continue;
      }

      const processingRun = await this.prisma.videoAnalysisRun.findFirst({
        where: {
          videoId: latestVideo.id,
          status: "processing"
        },
        orderBy: [{ updatedAt: "desc" }]
      });

      if (processingRun) {
        await this.reanalyzeContent(latestVideo.id, {
          preset: processingRun.preset as ReanalyzeContentOptions["preset"],
          includeScreenshots: processingRun.includeScreenshots,
          exportMarkdown: processingRun.exportMarkdown
        }).catch((error) => {
          console.error(`Failed to resume deep analysis for ${latestVideo.id}.`, error);
        });
        continue;
      }

      const currentInsight = this.toVideoInsight(latestVideo);

      if (!currentInsight) {
        continue;
      }

      const knownFolders =
        knownFoldersCache.get(currentInsight.platform) ??
        (await this.getKnownPlatformFolderNames(currentInsight.platform));

      if (!knownFoldersCache.has(currentInsight.platform)) {
        knownFoldersCache.set(currentInsight.platform, knownFolders);
      }

      await this.prisma.videoCard.update({
        where: { videoId: currentInsight.id },
        data: {
          analysisStatus: "processing",
          analysisError: null,
          summaryShort: "已进入后台分析，正在生成结构化知识卡片。",
          updatedAt: this.nowDate()
        }
      });

      try {
        const analyzedVideo = await this.analyzeVideoInsight(
          {
            ...currentInsight,
            analysisStatus: "processing",
            analysisError: undefined,
            summaryShort: "已进入后台分析，正在生成结构化知识卡片。"
          },
          llmConfig,
          knownFolders
        );

        await this.insertVideos([analyzedVideo]);
      } catch (error) {
        await this.prisma.videoCard.update({
          where: { videoId: currentInsight.id },
          data: {
            analysisStatus: "failed",
            analysisError: toErrorMessage(error),
            updatedAt: this.nowDate()
          }
        });
      }
    }
  }

  async login(): Promise<AppSession> {
    const now = this.nowDate();
    const seed = cloneDemoSession();
    const lastLoginAt = this.formatDateTime(now);

    await this.prisma.user.upsert({
      where: { id: DEFAULT_USER_ID },
      update: {
        platform: "cangzhi",
        username: seed.username,
        displayName: seed.displayName,
        avatarUrl: seed.avatarUrl,
        accountName: seed.displayName,
        updatedAt: now
      },
      create: {
        id: DEFAULT_USER_ID,
        platform: "cangzhi",
        username: seed.username,
        displayName: seed.displayName,
        avatarUrl: seed.avatarUrl,
        accountName: seed.displayName,
        createdAt: now,
        updatedAt: now
      }
    });

    await this.setAppSetting(SESSION_KEYS.isLoggedIn, "true");
    await this.setAppSetting(SESSION_KEYS.userId, DEFAULT_USER_ID);
    await this.setAppSetting(SESSION_KEYS.username, seed.username ?? DEFAULT_USER_ID);
    await this.setAppSetting(SESSION_KEYS.displayName, seed.displayName ?? "本地用户");
    await this.setAppSetting(SESSION_KEYS.avatarUrl, seed.avatarUrl ?? "");
    await this.setAppSetting(SESSION_KEYS.lastLoginAt, lastLoginAt);

    return this.getSession();
  }

  async getSession(): Promise<AppSession> {
    const settings = await this.getSettingMap();
    const user = await this.prisma.user.findUnique({
      where: { id: DEFAULT_USER_ID }
    });

    const displayName =
      this.normalizeNullableValue(settings.get(SESSION_KEYS.displayName)) ??
      user?.displayName ??
      user?.accountName ??
      cloneDemoSession().displayName;
    const username =
      this.normalizeNullableValue(settings.get(SESSION_KEYS.username)) ??
      user?.username ??
      cloneDemoSession().username;

    return {
      isLoggedIn: settings.get(SESSION_KEYS.isLoggedIn) === "true",
      userId: this.normalizeNullableValue(settings.get(SESSION_KEYS.userId)) ?? DEFAULT_USER_ID,
      username,
      displayName,
      avatarUrl:
        this.normalizeNullableValue(settings.get(SESSION_KEYS.avatarUrl)) ?? user?.avatarUrl ?? null,
      lastLoginAt: this.normalizeNullableValue(settings.get(SESSION_KEYS.lastLoginAt)),
      accountName: displayName
    };
  }

  async startLogin() {
    return this.login();
  }

  async getLoginStatus() {
    return this.getSession();
  }

  async logout() {
    await this.setAppSetting(SESSION_KEYS.isLoggedIn, "false");
    return this.getSession();
  }

  async listPlatforms(): Promise<PlatformConnection[]> {
    const seeds = cloneDemoPlatforms();
    const platforms = await Promise.all(
      seeds.map((item) => this.getPlatformStatus(item.platform))
    );

    return platforms.filter((item): item is PlatformConnection => item !== null);
  }

  async listPlatformFolders(platform: PlatformId | "all" = "all"): Promise<PlatformFolder[]> {
    const targetPlatforms =
      platform === "all"
        ? (["douyin", "bilibili", "xiaohongshu"] as const)
        : [platform];
    const folderMap = new Map<string, PlatformFolder>();

    for (const targetPlatform of targetPlatforms) {
      const folderNames = await this.getKnownPlatformFolderNames(targetPlatform);

      if (folderNames.length === 0) {
        continue;
      }

      const contentItems = await this.listContent({ platform: targetPlatform });
      const itemCounts = new Map<string, number>();

      for (const item of contentItems) {
        const folderName = this.getFolderName(item);

        if (!folderName || folderName === UNCATEGORIZED_FOLDER_LABEL) {
          continue;
        }

        itemCounts.set(folderName, (itemCounts.get(folderName) ?? 0) + 1);
      }

      for (const folderName of folderNames) {
        const key = `${targetPlatform}:${folderName}`;

        if (!folderMap.has(key)) {
          folderMap.set(key, {
            id: key,
            platform: targetPlatform,
            name: folderName,
            source: "platform",
            itemCount: itemCounts.get(folderName) ?? 0
          });
        }
      }
    }

    return Array.from(folderMap.values()).sort((left, right) => {
      if (left.platform !== right.platform) {
        return left.platform.localeCompare(right.platform);
      }

      return left.name.localeCompare(right.name, "zh-CN");
    });
  }

  async connectPlatform(platform: PlatformId) {
    if (!isSupportedPlatform(platform)) {
      return this.buildComingSoonPlatform(platform);
    }

    const settings = await this.getSettingMap();
    const storageStatePath = this.resolveStorageStatePathFromSettings(settings);
    const authFilePath = this.resolveDouyinAuthFilePathFromSettings(settings);
    const session = await this.browserAuthService.startInteractiveLogin(storageStatePath);

    await this.persistPlatformConnection({
      platform,
      accountName: session.accountName,
      authStatus: "connected",
      lastAuthorizedAt: this.formatDateTime(this.nowDate()),
      authMode: "browser-session",
      accountAvatarUrl: null,
      openId: null,
      authFilePath,
      storageStatePath,
      authMetadata: {
        authMode: "browser-session",
        storageStatePath,
        accountName: session.accountName
      }
    });

    return (await this.getPlatformStatus(platform)) ?? this.buildComingSoonPlatform(platform);
  }

  async disconnectPlatform(platform: PlatformId) {
    if (!isSupportedPlatform(platform)) {
      return this.buildComingSoonPlatform(platform);
    }

    const settings = await this.getSettingMap();
    const storageStatePath = this.resolveStorageStatePathFromSettings(settings);
    const authFilePath = this.resolveDouyinAuthFilePathFromSettings(settings);

    await this.browserAuthService.clearSession(storageStatePath);
    await this.oauthService.clearAuthorization(authFilePath);
    await this.persistPlatformConnection({
      platform,
      accountName: null,
      authStatus: "disconnected",
      lastAuthorizedAt: null,
      authMode: "browser-session",
      accountAvatarUrl: null,
      openId: null,
      authFilePath,
      storageStatePath,
      authMetadata: {
        authMode: "browser-session",
        storageStatePath
      }
    });

    return (await this.getPlatformStatus(platform)) ?? this.buildComingSoonPlatform(platform);
  }

  async reauthorizePlatform(platform: PlatformId) {
    if (!isSupportedPlatform(platform)) {
      return this.buildComingSoonPlatform(platform);
    }

    const settings = await this.getSettingMap();
    const storageStatePath = this.resolveStorageStatePathFromSettings(settings);
    const authFilePath = this.resolveDouyinAuthFilePathFromSettings(settings);

    await this.browserAuthService.clearSession(storageStatePath);
    await this.oauthService.clearAuthorization(authFilePath);
    return this.connectPlatform(platform);
  }

  async getPlatformStatus(platform: PlatformId): Promise<PlatformConnection | null> {
    if (!isSupportedPlatform(platform)) {
      return this.buildComingSoonPlatform(platform);
    }

    const settings = await this.getSettingMap();
    const storageStatePath = this.resolveStorageStatePathFromSettings(settings);
    const authFilePath = this.resolveDouyinAuthFilePathFromSettings(settings);
    const hasReusableState = await this.browserAuthService.hasReusableState(storageStatePath);
    const isBrowserSessionAlive = hasReusableState
      ? await this.browserAuthService.isSessionAlive(storageStatePath).catch(() => false)
      : false;
    const account = await this.prisma.platformAccount.findFirst({
      where: {
        userId: DEFAULT_USER_ID,
        platform
      },
      orderBy: { updatedAt: "desc" }
    });
    const hasKnownBinding = hasReusableState || Boolean(account?.accountName);
    const status: PlatformConnection["status"] = hasReusableState
      ? "connected"
      : hasKnownBinding
        ? "expired"
        : "disconnected";
    const accountName =
      account?.accountName ??
      this.normalizeNullableValue(settings.get(PLATFORM_SESSION_KEYS.douyinAccountName));
    const accountAvatarUrl =
      this.normalizeNullableValue(settings.get(PLATFORM_SESSION_KEYS.douyinAccountAvatarUrl)) ??
      account?.accountAvatar ??
      null;
    const description =
      status === "connected"
        ? isBrowserSessionAlive
          ? "已记录抖音网页登录态，可以直接同步网页收藏内容。"
          : "已检测到抖音网页登录态文件，同步时会再次校验登录态是否仍然有效。"
        : status === "expired"
          ? "检测到历史绑定信息，但当前缺少可用的网页登录态，请重新绑定。"
          : "未绑定抖音，请点击立即绑定并在浏览器中完成登录。";

    return {
      id: account?.id ?? DEFAULT_PLATFORM_ACCOUNT_ID,
      platform,
      label: "抖音",
      status,
      accountName,
      description,
      lastAuthorizedAt:
        this.normalizeNullableValue(settings.get(PLATFORM_SESSION_KEYS.douyinLastAuthorizedAt)) ??
        (account?.updatedAt ? this.formatDateTime(account.updatedAt) : null),
      lastSyncAt: await this.getLatestSyncTime(platform),
      isComingSoon: false,
      canConnect: !hasReusableState,
      canSync: hasReusableState,
      canDisconnect:
        status !== "disconnected" ||
        hasReusableState ||
        Boolean(account?.accountName),
      authMode: "browser-session",
      authFilePath,
      accountAvatarUrl: accountAvatarUrl ?? undefined,
      storageStatePath
    };
  }

  async startSync(payload: StartSyncInput) {
    const session = await this.getSession();

    if (!session.isLoggedIn) {
      throw new Error("请先登录藏知账号。");
    }

    if (!isSupportedPlatform(payload.platform)) {
      throw new Error("当前版本仅支持抖音同步，B站和小红书仍在预留中。");
    }

    const platformStatus = await this.getPlatformStatus(payload.platform);

    if (!platformStatus || platformStatus.status !== "connected") {
      throw new Error("请先在设置页完成抖音平台绑定后再同步。");
    }

    if (!platformStatus.canSync) {
      throw new Error("抖音登录态不可用，请重新点击立即绑定并完成登录后再同步。");
    }

    return this.runSyncByDate(
      payload.syncScopeValue,
      payload.platform,
      payload.platformAccountId
    );
  }

  async startSyncByDate(syncDate: string) {
    return this.startSync({
      userId: DEFAULT_USER_ID,
      platform: "douyin",
      platformAccountId: DEFAULT_PLATFORM_ACCOUNT_ID,
      syncMode: "by_date",
      syncScopeValue: syncDate
    });
  }

  private async runSyncByDate(
    syncDate: string,
    platform: PlatformId,
    platformAccountId: string
  ) {
    const settings = await this.getSettingMap();
    const storageStatePath = await this.getResolvedStorageStatePath();
    const taskId = `sync-${platform}-${syncDate}-${Date.now()}`;
    const now = this.nowDate();

    await this.prisma.syncTask.deleteMany({
      where: {
        syncDate,
        platform
      }
    });
    await this.prisma.syncTask.create({
      data: {
        id: taskId,
        userId: DEFAULT_USER_ID,
        platform,
        platformAccountId,
        syncMode: "by_date",
        syncScopeValue: syncDate,
        syncDate,
        status: "running",
        dataSource: "playwright",
        totalCount: 0,
        successCount: 0,
        failedCount: 0,
        createdAt: now,
        updatedAt: now
      }
    });
    await this.appendSyncLog(taskId, "info", "sync", `开始处理 ${syncDate} 的收藏同步。`);

    let dataSource: SyncRecord["dataSource"] = "playwright";
    let errorMessage: string | null = null;
    let warningMessage: string | null = null;

    try {
      await this.appendSyncLog(taskId, "info", "scrape", "开始抓取抖音收藏页。");
      const scrapeResult = await withRetry(
        () =>
          this.favoritesScraper.fetchByDate(
            storageStatePath,
            syncDate,
            path.join(this.storageRoot, "debug", "sync"),
            {
              headless: true
            }
          ),
        {
          retries: 1,
          delayMs: 1_000
        }
      );
      await this.appendSyncLog(
        taskId,
        "info",
        "scrape",
        `抓取完成，共拿到 ${scrapeResult.items.length} 条候选记录。`
      );
      await this.persistKnownPlatformFolders(platform, scrapeResult.folderNames);
      const knownFolders = await this.getKnownPlatformFolderNames(
        platform,
        scrapeResult.items.map((item) => item.folderName ?? "")
      );
      const storedSuccessfulVideos = await this.getStoredSuccessfulVideoMap(
        scrapeResult.items.map((item) => item.platformVideoId)
      );
      const pendingVideos = scrapeResult.items.map((item, index) => {
        const pendingVideo = this.createPendingVideoInsight(item, index, syncDate, knownFolders);
        const storedSuccessfulVideo = storedSuccessfulVideos.get(pendingVideo.id);

        return storedSuccessfulVideo
          ? this.mergeSyncedVideoWithStoredInsight(storedSuccessfulVideo, pendingVideo)
          : pendingVideo;
      });

      await this.appendSyncLog(taskId, "info", "persist", "开始写入待分析内容列表。");
      await this.replaceVideosForDate(syncDate, pendingVideos);

      const task = await this.prisma.syncTask.update({
        where: { id: taskId },
        data: {
          totalCount: pendingVideos.length,
          warningMessage: scrapeResult.warningMessage ?? null,
          updatedAt: this.nowDate()
        }
      });
      await this.appendSyncLog(
        taskId,
        "info",
        "sync",
        `已写入 ${pendingVideos.length} 条内容列表，开始后台逐条分析。`
      );

      const job = this.processSyncQueue({
        taskId,
        items: scrapeResult.items,
        knownFolders,
        syncDate,
        platform,
        platformAccountId,
        storageStatePath,
        settings,
        initialWarningMessage: scrapeResult.warningMessage ?? null,
        storedSuccessfulVideos
      }).finally(() => {
        this.activeSyncJobs.delete(taskId);
      });

      this.activeSyncJobs.set(taskId, job);

      return this.toSyncRecord(task);
    } catch (error) {
      errorMessage = toErrorMessage(error);
      await this.appendSyncLog(
        taskId,
        this.isLoginBlockingError(error) ? "error" : "warning",
        "sync",
        `真实抓取失败：${errorMessage}`
      );

      if (this.isLoginBlockingError(error)) {
        await this.prisma.syncTask.update({
          where: { id: taskId },
          data: {
            status: "partial",
            dataSource,
            errorMessage,
            warningMessage: null,
            updatedAt: this.nowDate()
          }
        });
        throw error;
      }

      dataSource = "mock";
      await this.appendSyncLog(
        taskId,
        "warning",
        "fallback",
        `真实抓取失败，已切换到演示数据：${errorMessage}`
      );
      const nextVideos = createGeneratedVideos(syncDate);

      await this.appendSyncLog(taskId, "info", "persist", "开始写入本地数据库。");
      await this.replaceVideosForDate(syncDate, nextVideos);

      warningMessage = this.joinMessages(
        `真实抓取失败，已回退到演示数据：${errorMessage}`,
        "当前同步结果来自演示数据。"
      );

      const summary = this.summarizeSync(nextVideos, dataSource);
      const task = await this.prisma.syncTask.update({
        where: { id: taskId },
        data: {
          status: summary.status,
          dataSource,
          totalCount: nextVideos.length,
          successCount: summary.successCount,
          failedCount: summary.failedCount,
          errorMessage,
          warningMessage,
          updatedAt: this.nowDate()
        }
      });
      await this.prisma.platformAccount.updateMany({
        where: {
          userId: DEFAULT_USER_ID,
          platform
        },
        data: {
          lastSyncAt: this.formatDateTime(task.updatedAt)
        }
      });
      await this.appendSyncLog(
        taskId,
        "warning",
        "sync",
        `同步完成：${summary.successCount} 条成功，${summary.failedCount} 条失败。`
      );

      return this.toSyncRecord(task);
    }
  }

  private createPendingVideoInsight(
    item: DouyinFavoriteItem,
    index: number,
    syncDate: string,
    knownFolders: string[] = []
  ): VideoInsight {
    const excerpt = item.excerpt && item.excerpt !== item.title ? item.excerpt : item.title;
    const transcript = this.transcriptService.buildTranscript(item);
    const favoriteTime = item.favoriteTime ?? "00:00";
    const favoriteDate = item.favoriteDate ?? syncDate;
    const resolvedFolderName =
      normalizeFolderName(item.folderName) ||
      this.matchKnownFolderFromText(`${item.title} ${excerpt}`, knownFolders) ||
      "";
    const transcriptStatusSummary =
      transcript.transcriptSource.startsWith("asr_")
        ? `已通过 ${transcript.transcriptSource.replace(/^asr_/, "")} 完成音频转写`
        : transcript.isFallback
          ? "当前使用页面文本兜底转写"
          : `已提取 ${transcript.transcriptSource} 文本`;

    return {
      id: item.platformVideoId,
      platform: "douyin",
      sourcePlatform: "douyin",
      contentType: "video",
      title: this.resolveFavoriteItemTitle(item),
      authorName: item.authorName || "抖音作者",
      sourceUrl: item.videoUrl,
      favoriteDate,
      favoriteTime,
      favoritedAt: item.favoriteTime ? `${favoriteDate} ${favoriteTime}` : favoriteDate,
      syncedAt: this.formatDateTime(this.nowDate()),
      durationMinutes: 1,
      topicCategory: "待分类",
      keywords: ["待分析", "抖音收藏"],
      suggestedTags: ["Playwright 抓取", "待分析", item.source],
      recommendedToReview: false,
      recommendedReason: "已完成收藏同步，等待进入后台分析队列。",
      analysisStatus: "queued",
      transcriptSource: transcript.transcriptSource,
      summaryShort: "已抓取抖音收藏元数据，等待进入后台分析队列。",
      summaryDetailed: `当前已同步标题、作者与链接。抓取来源：${item.source}。${transcriptStatusSummary}。页面可见文本：${excerpt}`,
      keyPoints: [
        "已同步收藏视频的标题与链接",
        item.favoriteDate
          ? `已识别收藏日期为 ${item.favoriteDate}${item.favoriteTime ? ` ${item.favoriteTime}` : ""}`
          : "当前未识别到可靠收藏日期，先按所选日期归档",
        transcriptStatusSummary,
        "内容列表已写入本地数据库",
        "后台将继续执行转写增强与摘要分析"
      ],
      valueSummary: "当前条目已进入后台分析队列，可先浏览列表。",
      transcript: transcript.cleanedTranscript,
      rawTranscript: transcript.rawTranscript,
      videoUrl: item.mediaUrlCandidates[0] || item.videoUrl,
      userNote: "",
      platformExtra: {
        收藏来源: "抖音收藏",
        抓取路径: item.source,
        转写来源: transcript.transcriptSource,
        ...(resolvedFolderName
          ? {
              folderName: resolvedFolderName,
              folder_name: resolvedFolderName,
              收藏夹: resolvedFolderName,
              folderSource: normalizeFolderName(item.folderName) ? "platform" : "classified"
            }
          : {})
      }
    };
  }

  private async processSyncQueue(input: {
    taskId: string;
    items: DouyinFavoriteItem[];
    knownFolders: string[];
    syncDate: string;
    platform: PlatformId;
    platformAccountId: string;
    storageStatePath: string;
    settings: Map<string, string>;
    initialWarningMessage: string | null;
    storedSuccessfulVideos: Map<string, VideoInsight>;
  }) {
    const transcriptSummary = {
      totalCount: input.items.length,
      fallbackCount: 0,
      asrAttempted: 0,
      asrSucceeded: 0,
      asrFailed: 0,
      skippedMissingApiKey: 0,
      skippedMissingMedia: 0,
      skippedUnsupportedProvider: 0
    };
    const analysisSummary = {
      totalCount: input.items.length,
      successCount: 0,
      failedCount: 0,
      skippedMissingApiKey: 0,
      skippedEmptyTranscript: 0,
      fallbackLocalCount: 0
    };
    let successCount = 0;
    let failedCount = 0;

    try {
      for (const [index, item] of input.items.entries()) {
        const processed = await this.processScrapedItem(
          item,
          index,
          input.syncDate,
          input.storageStatePath,
          input.settings,
          input.knownFolders,
          input.taskId,
          input.storedSuccessfulVideos.get(item.platformVideoId)
        );

        await this.insertVideos([processed.video]);

        transcriptSummary.fallbackCount += processed.transcriptSummary.fallbackCount;
        transcriptSummary.asrAttempted += processed.transcriptSummary.asrAttempted;
        transcriptSummary.asrSucceeded += processed.transcriptSummary.asrSucceeded;
        transcriptSummary.asrFailed += processed.transcriptSummary.asrFailed;
        transcriptSummary.skippedMissingApiKey += processed.transcriptSummary.skippedMissingApiKey;
        transcriptSummary.skippedMissingMedia += processed.transcriptSummary.skippedMissingMedia;
        transcriptSummary.skippedUnsupportedProvider +=
          processed.transcriptSummary.skippedUnsupportedProvider;

        analysisSummary.successCount += processed.analysisSummary.successCount;
        analysisSummary.failedCount += processed.analysisSummary.failedCount;
        analysisSummary.skippedMissingApiKey += processed.analysisSummary.skippedMissingApiKey;
        analysisSummary.skippedEmptyTranscript += processed.analysisSummary.skippedEmptyTranscript;
        analysisSummary.fallbackLocalCount += processed.analysisSummary.fallbackLocalCount;

        if (processed.video.analysisStatus === "success") {
          successCount += 1;
        } else if (processed.video.analysisStatus === "failed") {
          failedCount += 1;
        }

        await this.prisma.syncTask.update({
          where: { id: input.taskId },
          data: {
            status: "running",
            successCount,
            failedCount,
            updatedAt: this.nowDate()
          }
        });

        await this.appendSyncLog(
          input.taskId,
          "info",
          "progress",
          `已完成 ${index + 1}/${input.items.length} 条内容分析。`
        );
      }

      const warningMessage = this.joinMessages(
        input.initialWarningMessage,
        this.buildTranscriptWarningMessage(transcriptSummary),
        this.buildAnalysisWarningMessage(analysisSummary)
      );
      const status =
        failedCount > 0 || analysisSummary.failedCount > 0
          ? ("partial" as const)
          : ("completed" as const);
      const task = await this.prisma.syncTask.update({
        where: { id: input.taskId },
        data: {
          status,
          successCount,
          failedCount,
          warningMessage,
          updatedAt: this.nowDate()
        }
      });

      await this.prisma.platformAccount.updateMany({
        where: {
          userId: DEFAULT_USER_ID,
          platform: input.platform
        },
        data: {
          lastSyncAt: this.formatDateTime(task.updatedAt)
        }
      });
      await this.appendSyncLog(
        input.taskId,
        failedCount > 0 ? "warning" : "info",
        "sync",
        `后台分析完成：${successCount} 条成功，${failedCount} 条失败。`
      );
    } catch (error) {
      const message = toErrorMessage(error);

      await this.prisma.syncTask.update({
        where: { id: input.taskId },
        data: {
          status: "partial",
          failedCount: Math.max(failedCount, 1),
          errorMessage: message,
          updatedAt: this.nowDate()
        }
      });
      await this.appendSyncLog(input.taskId, "error", "sync", `后台分析中断：${message}`);
    }
  }

  private async processScrapedItem(
    item: DouyinFavoriteItem,
    index: number,
    syncDate: string,
    storageStatePath: string,
    settings: Map<string, string>,
    knownFolders: string[],
    taskId?: string,
    storedSuccessfulVideo?: VideoInsight
  ) {
    const asrConfig = this.resolveAsrConfig(settings);
    const llmConfig = this.resolveLlmConfig(settings);
    const transcriptSummary = {
      fallbackCount: 0,
      asrAttempted: 0,
      asrSucceeded: 0,
      asrFailed: 0,
      skippedMissingApiKey: 0,
      skippedMissingMedia: 0,
      skippedUnsupportedProvider: 0
    };
    const analysisSummary = {
      successCount: 0,
      failedCount: 0,
      skippedMissingApiKey: 0,
      skippedEmptyTranscript: 0,
      fallbackLocalCount: 0
    };
    const baseVideo = this.createPendingVideoInsight(item, index, syncDate, knownFolders);

    if (storedSuccessfulVideo) {
      analysisSummary.successCount += 1;

      return {
        video: this.mergeSyncedVideoWithStoredInsight(storedSuccessfulVideo, baseVideo),
        transcriptSummary,
        analysisSummary
      };
    }

    let transcript = {
      transcriptSource: baseVideo.transcriptSource ?? "excerpt",
      rawTranscript: baseVideo.rawTranscript ?? baseVideo.transcript,
      cleanedTranscript: baseVideo.transcript,
      isFallback:
        baseVideo.transcriptSource === "excerpt" || baseVideo.transcriptSource === "description"
    };

    try {
      await this.prisma.videoCard.update({
        where: { videoId: baseVideo.id },
        data: {
          analysisStatus: "processing",
          analysisError: null,
          summaryShort: "已进入后台分析，正在生成结构化知识卡片。",
          updatedAt: this.nowDate()
        }
      });

      if (transcript.transcriptSource === "excerpt" || transcript.transcriptSource === "description") {
        transcriptSummary.fallbackCount += 1;
      }

      if (this.shouldAttemptAsr(transcript.transcriptSource, asrConfig)) {
        transcriptSummary.asrAttempted += 1;

        const asrAttempt = await this.asrService.transcribeWithFallback(
          item,
          storageStatePath,
          asrConfig
        );

        if (asrAttempt.status === "success" && asrAttempt.result) {
          const builtTranscript = this.transcriptService.buildFromSource(
            item,
            asrAttempt.result.transcriptSource,
            asrAttempt.result.rawTranscript
          );

          if (builtTranscript) {
            transcript = builtTranscript;
            transcriptSummary.asrSucceeded += 1;
          } else {
            transcriptSummary.asrFailed += 1;
          }
        } else if (asrAttempt.status === "failed") {
          transcriptSummary.asrFailed += 1;
        } else if (asrAttempt.reason === "missing_api_key") {
          transcriptSummary.skippedMissingApiKey += 1;
        } else if (asrAttempt.reason === "missing_media_url") {
          transcriptSummary.skippedMissingMedia += 1;
        } else if (asrAttempt.reason === "unsupported_provider") {
          transcriptSummary.skippedUnsupportedProvider += 1;
        }
      }

      const transcriptStatusSummary =
        transcript.transcriptSource.startsWith("asr_")
          ? `已通过 ${transcript.transcriptSource.replace(/^asr_/, "")} 完成音频转写`
          : transcript.isFallback
            ? "当前使用页面文本兜底转写"
            : `已提取 ${transcript.transcriptSource} 文本`;
      const enrichedBase: VideoInsight = {
        ...baseVideo,
        transcriptSource: transcript.transcriptSource,
        transcript: transcript.cleanedTranscript,
        rawTranscript: transcript.rawTranscript,
        summaryDetailed: `当前已同步标题、作者与链接。抓取来源：${item.source}。${transcriptStatusSummary}。页面可见文本：${item.excerpt || item.title}`,
        keyPoints: [
          "已同步收藏视频的标题与链接",
          item.favoriteDate
            ? `已识别收藏日期为 ${item.favoriteDate}${item.favoriteTime ? ` ${item.favoriteTime}` : ""}`
            : "当前未识别到可靠收藏日期，先按所选日期归档",
          transcriptStatusSummary,
          "已进入后台逐条分析队列",
          "分析完成后会自动刷新知识卡片"
        ],
        platformExtra: {
          ...(baseVideo.platformExtra ?? {}),
          转写来源: transcript.transcriptSource
        }
      };
      const analyzedVideo = await this.analyzeVideoInsight(enrichedBase, llmConfig, knownFolders);

      if (taskId) {
        await this.appendSyncLog(
          taskId,
          analyzedVideo.analysisStatus === "success" ? "info" : "warning",
          "analyze",
          `${analyzedVideo.title} -> ${analyzedVideo.analysisStatus} (${analyzedVideo.topicCategory})`
        );
      }

      if (analyzedVideo.analysisStatus === "success") {
        analysisSummary.successCount += 1;
      } else if (analyzedVideo.analysisStatus === "failed") {
        analysisSummary.failedCount += 1;
      } else if (analyzedVideo.analysisError === "missing_api_key") {
        analysisSummary.skippedMissingApiKey += 1;
      } else {
        analysisSummary.skippedEmptyTranscript += 1;
      }

      if (analyzedVideo.suggestedTags.includes("本地兜底")) {
        analysisSummary.fallbackLocalCount += 1;
      }

      return {
        video: analyzedVideo,
        transcriptSummary,
        analysisSummary
      };
    } catch (error) {
      const failedVideo: VideoInsight = {
        ...baseVideo,
        analysisStatus: "failed",
        analysisError: toErrorMessage(error),
        summaryShort: "后台分析失败，请稍后重试。",
        summaryDetailed: `${baseVideo.summaryDetailed} 当前错误：${toErrorMessage(error)}`,
        recommendedReason: `后台分析失败：${toErrorMessage(error)}`,
        suggestedTags: Array.from(new Set([...baseVideo.suggestedTags, "分析失败"]))
      };

      if (taskId) {
        await this.appendSyncLog(
          taskId,
          "error",
          "analyze",
          `${failedVideo.title} -> failed (${failedVideo.analysisError})`
        );
      }

      analysisSummary.failedCount += 1;

      return {
        video: failedVideo,
        transcriptSummary,
        analysisSummary
      };
    }
  }

  async getTaskStatus(taskId: string) {
    const task = await this.prisma.syncTask.findUnique({
      where: { id: taskId }
    });

    return task ? this.toSyncRecord(task) : null;
  }

  async listHistory() {
    const tasks = await this.prisma.syncTask.findMany({
      orderBy: [{ syncDate: "desc" }, { updatedAt: "desc" }]
    });

    return tasks.map((task) => this.toSyncRecord(task));
  }

  async listSyncLogs(limit = 80): Promise<SyncLogEntry[]> {
    const logs = await this.prisma.$queryRaw<
      Array<{
        id: string;
        sync_task_id: string;
        level: string;
        phase: string;
        message: string;
        created_at: string | Date;
      }>
    >`SELECT id, sync_task_id, level, phase, message, created_at FROM sync_logs ORDER BY created_at DESC LIMIT ${limit}`;

    return logs.map((log) => ({
      id: log.id,
      syncTaskId: log.sync_task_id,
      level: log.level as SyncLogEntry["level"],
      phase: log.phase,
      message: log.message,
      createdAt:
        log.created_at instanceof Date ? this.formatDateTime(log.created_at) : log.created_at
    }));
  }

  async listContent(filters: ContentFilters = {}) {
    const normalizedSyncDate = normalizeCalendarDate(filters.syncDate);
    const orderBy =
      filters.sortBy === "oldest"
        ? [{ favoriteDate: "asc" as const }, { favoriteTime: "asc" as const }]
        : [{ favoriteDate: "desc" as const }, { favoriteTime: "desc" as const }];
    const videos = await this.prisma.video.findMany({
      where: this.buildVideoWhere(filters),
      include: {
        transcript: true,
        card: true
      },
      orderBy
    });

    return videos
      .map((item) => this.toVideoInsight(item))
      .filter(
        (item): item is ContentInsight =>
          item !== null &&
          (!normalizedSyncDate || isSameCalendarDate(item.favoriteDate, normalizedSyncDate))
      );
  }

  async listVideos(filters: VideoFilters = {}) {
    return this.listContent(filters);
  }

  async getContentDetail(contentId: string) {
    const video = await this.prisma.video.findUnique({
      where: { id: contentId },
      include: {
        transcript: true,
        card: true
      }
    });

    return this.toVideoInsight(video);
  }

  async getVideoDetail(videoId: string) {
    return this.getContentDetail(videoId);
  }

  async reanalyzeContent(contentId: string, options: ReanalyzeContentOptions = {}) {
    const video = await this.prisma.video.findUnique({
      where: { id: contentId },
      include: {
        transcript: true,
        card: true
      }
    });

    const currentInsight = this.toVideoInsight(video);

    if (!currentInsight) {
      return null;
    }

    if (!video) {
      return null;
    }

    const settings = await this.getSettingMap();
    const videoAnalysisConfig = this.resolveVideoAnalysisConfig(settings);
    const resolvedOptions = this.resolveReanalyzeContentOptions(options, videoAnalysisConfig);
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const now = this.nowDate();

    await this.prisma.videoCard.update({
      where: { videoId: contentId },
      data: {
        analysisStatus: "processing",
        analysisError: null,
        updatedAt: now
      }
    });

    await this.prisma.videoAnalysisRun.create({
      data: {
        id: runId,
        videoId: contentId,
        preset: resolvedOptions.preset,
        includeScreenshots: resolvedOptions.includeScreenshots,
        exportMarkdown: resolvedOptions.exportMarkdown,
        frameCount: resolvedOptions.frameCount,
        status: "processing",
        createdAt: now,
        updatedAt: now
      }
    });

    try {
      this.assertVideoAnalysisReady(videoAnalysisConfig);

      const pipelineSource = await this.prepareVideoPipelineSource(
        video,
        currentInsight,
        runId,
        settings,
        videoAnalysisConfig,
        resolvedOptions
      );
      const transcriptAttempt = await this.asrService.transcribeLocalMediaFile(
        pipelineSource.audioPath,
        this.resolveAsrConfig(settings)
      );
      const transcriptText =
        transcriptAttempt.status === "success" && transcriptAttempt.result
          ? transcriptAttempt.result.rawTranscript
          : currentInsight.rawTranscript ?? currentInsight.transcript;
      const transcriptSource =
        transcriptAttempt.status === "success" && transcriptAttempt.result
          ? transcriptAttempt.result.transcriptSource
          : currentInsight.transcriptSource ?? "stored";
      const refreshedVideo = await this.prisma.video.findUnique({
        where: { id: contentId },
        select: { rawMetadataJson: true }
      });
      const deepAnalysis = this.applyDeepAnalysisFallbacks(
        await this.videoDeepAnalysisService.analyze(
          {
            title: currentInsight.title,
            authorName: currentInsight.authorName,
            transcript: transcriptText,
            durationSeconds: video.durationSeconds ?? currentInsight.durationMinutes * 60,
            includeScreenshots: resolvedOptions.includeScreenshots,
            frameAnalyses: pipelineSource.frameAnalyses
          },
          this.resolveVideoDeepAnalysisConfig(videoAnalysisConfig, resolvedOptions)
        ),
        refreshedVideo?.rawMetadataJson ?? video.rawMetadataJson
      );
      const nextInsight = this.applyDeepAnalysisToInsight(
        currentInsight,
        deepAnalysis,
        transcriptText,
        transcriptSource
      );
      const markdownPath = resolvedOptions.exportMarkdown
        ? (
            await this.markdownExportService.exportVideoNote(
              nextInsight,
              deepAnalysis,
              videoAnalysisConfig.obsidianExportDir
            )
          ).markdownPath
        : null;

      await this.persistDeepAnalysisResult({
        contentId,
        runId,
        transcriptText,
        transcriptSource,
        deepAnalysis,
        frameAnalyses: pipelineSource.frameAnalyses,
        sourcePath: pipelineSource.sourcePath,
        audioPath: pipelineSource.audioPath,
        markdownPath
      });

      return this.getContentDetail(contentId);
    } catch (error) {
      const errorMessage = toVideoAnalysisMessage(error);
      await this.prisma.videoAnalysisRun.update({
        where: { id: runId },
        data: {
          status: "failed",
          errorMessage,
          updatedAt: this.nowDate()
        }
      });
      await this.prisma.videoCard.update({
        where: { videoId: contentId },
        data: {
          analysisStatus: "failed",
          analysisError: errorMessage,
          updatedAt: this.nowDate()
        }
      });
      throw new Error(errorMessage);
    }
  }

  async reanalyzeVideo(videoId: string, options?: ReanalyzeContentOptions) {
    return this.reanalyzeContent(videoId, options);
  }

  async exportContentMarkdown(contentId: string) {
    const detail = await this.getContentDetail(contentId);

    if (!detail) {
      return null;
    }

    const card = await this.prisma.videoCard.findUnique({
      where: { videoId: contentId }
    });
    const deepAnalysis = this.parseDeepAnalysisResult(card?.deepAnalysisJson);

    if (!deepAnalysis) {
      throw new Error(
        "当前条目还没有可导出的深度分析结果，请先在详情页重新分析一次。"
      );
    }

    const settings = await this.getSettingMap();
    const videoAnalysisConfig = this.resolveVideoAnalysisConfig(settings);
    const exportResult = await this.markdownExportService.exportVideoNote(
      detail,
      deepAnalysis,
      videoAnalysisConfig.obsidianExportDir
    );

    await this.prisma.videoCard.update({
      where: { videoId: contentId },
      data: {
        markdownExportPath: exportResult.markdownPath,
        updatedAt: this.nowDate()
      }
    });
    await this.prisma.videoAnalysisRun.updateMany({
      where: {
        videoId: contentId,
        status: "success"
      },
      data: {
        notePath: exportResult.markdownPath,
        updatedAt: this.nowDate()
      }
    });

    return this.getContentDetail(contentId);
  }

  async updateContentNote(contentId: string, note: string) {
    const existing = await this.prisma.videoCard.findUnique({
      where: { videoId: contentId }
    });

    if (!existing) {
      return null;
    }

    await this.prisma.videoCard.update({
      where: { videoId: contentId },
      data: {
        userNote: note
      }
    });

    return this.getContentDetail(contentId);
  }

  async updateVideoNote(videoId: string, note: string) {
    return this.updateContentNote(videoId, note);
  }

  async searchCards(query: string) {
    return this.listContent({ searchQuery: query });
  }

  async getSettings(): Promise<SettingsGroup[]> {
    const values = await this.getSettingMap();
    const storageStatePath = this.resolveStorageStatePathFromSettings(values);
    const authFilePath = this.resolveDouyinAuthFilePathFromSettings(values);

    return cloneDemoSettings().map((group) => ({
      ...group,
      items: group.items.map((item) => ({
        ...item,
          value:
            values.get(item.key) ??
            (item.key === SETTINGS_KEYS.localDbPath
              ? this.dbPath
              : item.key === SETTINGS_KEYS.storageStatePath
                ? storageStatePath
                : item.key === SETTINGS_KEYS.obsidianExportDir
                  ? this.defaultObsidianExportDir
                : item.key === SETTINGS_KEYS.douyinOauthAuthFilePath
                  ? authFilePath
                : item.value)
        }))
    }));
  }

  async setSetting(payload: UpdateSettingInput) {
    if (MANAGED_PATH_SETTING_KEYS.has(payload.key)) {
      await this.syncManagedStorageSettings();
      return this.getSettings();
    }

    await this.setAppSetting(payload.key, payload.value);

    if (payload.key === SETTINGS_KEYS.storageStatePath) {
      await this.setAppSetting(PLATFORM_SESSION_KEYS.douyinStorageStatePath, payload.value);
    }

    if (payload.key === SETTINGS_KEYS.douyinOauthAuthFilePath) {
      await this.setAppSetting(PLATFORM_SESSION_KEYS.douyinOauthAuthFilePath, payload.value);
    }

    return this.getSettings();
  }

  private async ensureSchema() {
    const statements = [
      "PRAGMA foreign_keys = ON",
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        username TEXT,
        display_name TEXT,
        avatar_url TEXT,
        account_name TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS platform_accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        platform_account_id TEXT NOT NULL,
        account_name TEXT,
        account_avatar TEXT,
        auth_status TEXT NOT NULL,
        auth_metadata_json TEXT,
        last_sync_at TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS sync_tasks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT 'douyin',
        platform_account_id TEXT,
        sync_mode TEXT NOT NULL DEFAULT 'by_date',
        sync_scope_value TEXT,
        sync_date TEXT NOT NULL,
        status TEXT NOT NULL,
        data_source TEXT,
        total_count INTEGER NOT NULL DEFAULT 0,
        success_count INTEGER NOT NULL DEFAULT 0,
        failed_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        warning_message TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS sync_logs (
        id TEXT PRIMARY KEY,
        sync_task_id TEXT NOT NULL,
        level TEXT NOT NULL,
        phase TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sync_task_id) REFERENCES sync_tasks(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS videos (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        platform_account_id TEXT,
        content_type TEXT NOT NULL DEFAULT 'video',
        platform_video_id TEXT NOT NULL,
        title TEXT,
        author_name TEXT,
        author_id TEXT,
        video_url TEXT,
        cover_url TEXT,
        duration_seconds INTEGER,
        published_at TEXT,
        favorite_date TEXT NOT NULL,
        favorite_time TEXT NOT NULL,
        raw_metadata_json TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS video_transcripts (
        id TEXT PRIMARY KEY,
        video_id TEXT NOT NULL UNIQUE,
        transcript_source TEXT,
        transcript_text TEXT NOT NULL,
        cleaned_text TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS video_cards (
        id TEXT PRIMARY KEY,
        video_id TEXT NOT NULL UNIQUE,
        summary_short TEXT NOT NULL,
        summary_detailed TEXT NOT NULL,
        key_points_json TEXT NOT NULL,
        topic_category TEXT NOT NULL,
        keywords_json TEXT NOT NULL,
        suggested_tags_json TEXT NOT NULL,
        recommended_to_review BOOLEAN NOT NULL DEFAULT 0,
        recommended_reason TEXT NOT NULL,
        value_summary TEXT NOT NULL DEFAULT '',
        user_note TEXT NOT NULL DEFAULT '',
        analysis_status TEXT NOT NULL,
        analysis_error TEXT,
        video_type TEXT,
        deep_analysis_json TEXT,
        markdown_export_path TEXT,
        has_steps BOOLEAN NOT NULL DEFAULT 0,
        platform_extra_json TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS video_analysis_runs (
        id TEXT PRIMARY KEY,
        video_id TEXT NOT NULL,
        preset TEXT NOT NULL,
        include_screenshots BOOLEAN NOT NULL DEFAULT 1,
        export_markdown BOOLEAN NOT NULL DEFAULT 0,
        frame_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        error_message TEXT,
        source_video_path TEXT,
        audio_path TEXT,
        note_path TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS video_keyframes (
        id TEXT PRIMARY KEY,
        video_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        timestamp_ms INTEGER NOT NULL,
        image_path TEXT NOT NULL,
        visible_text TEXT NOT NULL DEFAULT '',
        frame_summary TEXT NOT NULL DEFAULT '',
        frame_type TEXT NOT NULL DEFAULT 'other',
        importance_score INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
        FOREIGN KEY (run_id) REFERENCES video_analysis_runs(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE VIEW IF NOT EXISTS content_items AS
        SELECT
          id,
          user_id,
          platform,
          platform_account_id,
          platform_video_id AS platform_item_id,
          content_type,
          title,
          author_name,
          author_id,
          video_url AS source_url,
          cover_url,
          duration_seconds,
          published_at,
          (favorite_date || ' ' || favorite_time) AS favorited_at,
          raw_metadata_json,
          created_at,
          updated_at
        FROM videos`,
      `CREATE VIEW IF NOT EXISTS content_transcripts AS
        SELECT
          id,
          video_id AS content_item_id,
          transcript_source,
          transcript_text,
          cleaned_text,
          created_at,
          updated_at
        FROM video_transcripts`,
      `CREATE VIEW IF NOT EXISTS content_cards AS
        SELECT
          id,
          video_id AS content_item_id,
          summary_short,
          summary_detailed,
          key_points_json,
          topic_category,
          keywords_json,
          suggested_tags_json,
          recommended_to_review,
          recommended_reason,
          user_note,
          analysis_status,
          analysis_error,
          video_type,
          deep_analysis_json,
          markdown_export_path,
          has_steps,
          platform_extra_json,
          created_at,
          updated_at
        FROM video_cards`,
      "CREATE INDEX IF NOT EXISTS idx_videos_favorite_date ON videos(favorite_date)",
      "CREATE INDEX IF NOT EXISTS idx_platform_accounts_platform ON platform_accounts(platform)",
      "CREATE INDEX IF NOT EXISTS idx_sync_tasks_sync_date ON sync_tasks(sync_date)",
      "CREATE INDEX IF NOT EXISTS idx_sync_logs_created_at ON sync_logs(created_at)",
      "CREATE INDEX IF NOT EXISTS idx_video_analysis_runs_video_id ON video_analysis_runs(video_id)",
      "CREATE INDEX IF NOT EXISTS idx_video_keyframes_run_id ON video_keyframes(run_id)"
    ];

    for (const statement of statements) {
      await this.prisma.$executeRawUnsafe(statement);
    }

    await this.ensureColumn("sync_tasks", "data_source", "TEXT");
    await this.ensureColumn("sync_tasks", "platform", "TEXT NOT NULL DEFAULT 'douyin'");
    await this.ensureColumn("sync_tasks", "platform_account_id", "TEXT");
    await this.ensureColumn("sync_tasks", "sync_mode", "TEXT NOT NULL DEFAULT 'by_date'");
    await this.ensureColumn("sync_tasks", "sync_scope_value", "TEXT");
    await this.ensureColumn("sync_tasks", "warning_message", "TEXT");
    await this.ensureColumn("users", "email", "TEXT");
    await this.ensureColumn("users", "phone", "TEXT");
    await this.ensureColumn("users", "username", "TEXT");
    await this.ensureColumn("users", "display_name", "TEXT");
    await this.ensureColumn("users", "avatar_url", "TEXT");
    await this.ensureColumn("videos", "platform_account_id", "TEXT");
    await this.ensureColumn("videos", "content_type", "TEXT NOT NULL DEFAULT 'video'");
    await this.ensureColumn("video_cards", "value_summary", "TEXT NOT NULL DEFAULT ''");
    await this.ensureColumn("video_cards", "video_type", "TEXT");
    await this.ensureColumn("video_cards", "deep_analysis_json", "TEXT");
    await this.ensureColumn("video_cards", "markdown_export_path", "TEXT");
    await this.ensureColumn("video_cards", "has_steps", "BOOLEAN NOT NULL DEFAULT 0");
    await this.ensureColumn("video_cards", "platform_extra_json", "TEXT");
    await this.ensureColumn("video_analysis_runs", "source_video_path", "TEXT");
    await this.ensureColumn("video_analysis_runs", "audio_path", "TEXT");
    await this.ensureColumn("video_analysis_runs", "note_path", "TEXT");
    await this.ensureColumn("video_analysis_runs", "error_message", "TEXT");
    await this.ensurePlatformAccountUniqueness();
  }

  private async ensureColumn(tableName: string, columnName: string, definition: string) {
    const columns = await this.prisma.$queryRawUnsafe<Array<{ name: string }>>(
      `PRAGMA table_info(${tableName})`
    );

    if (!columns.some((column) => column.name === columnName)) {
      await this.prisma.$executeRawUnsafe(
        `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
      );
    }
  }

  private async ensurePlatformAccountUniqueness() {
    const duplicates = await this.prisma.$queryRawUnsafe<
      Array<{ platform: string; platform_account_id: string }>
    >(
      `SELECT platform, platform_account_id
       FROM platform_accounts
       GROUP BY platform, platform_account_id
       HAVING COUNT(*) > 1`
    );

    for (const duplicate of duplicates) {
      const rows = await this.prisma.platformAccount.findMany({
        where: {
          platform: duplicate.platform,
          platformAccountId: duplicate.platform_account_id
        },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        select: { id: true }
      });
      const idsToDelete = rows.slice(1).map((row) => row.id);

      if (idsToDelete.length > 0) {
        await this.prisma.platformAccount.deleteMany({
          where: {
            id: {
              in: idsToDelete
            }
          }
        });
      }
    }

    await this.prisma.$executeRawUnsafe(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_accounts_platform_account_id ON platform_accounts(platform, platform_account_id)"
    );
  }

  private async seedBaseData() {
    const now = this.nowDate();

    await this.prisma.user.upsert({
      where: { id: DEFAULT_USER_ID },
      update: {},
      create: {
        id: DEFAULT_USER_ID,
        platform: "cangzhi",
        username: cloneDemoSession().username,
        displayName: cloneDemoSession().displayName,
        accountName: cloneDemoSession().displayName,
        createdAt: now,
        updatedAt: now
      }
    });

    await this.seedDefaultSettings();
    return;

    const videoCount = await this.prisma.video.count();
    if (videoCount === 0) {
      await this.insertVideos(cloneDemoVideos());
    }

    const syncCount = await this.prisma.syncTask.count();
    if (syncCount === 0) {
      for (const record of cloneDemoSyncRecords()) {
        const taskTime = this.parseDateTime(record.lastRunAt);

        await this.prisma.syncTask.create({
          data: {
            id: record.id,
            userId: DEFAULT_USER_ID,
            platform: record.platform,
            platformAccountId: record.platformAccountId,
            syncMode: record.syncMode,
            syncScopeValue: record.syncScopeValue,
            syncDate: record.syncDate,
            status: record.status,
            dataSource: record.dataSource ?? "mock",
            totalCount: record.totalCount,
            successCount: record.successCount,
            failedCount: record.failedCount,
            errorMessage: record.errorMessage ?? null,
            warningMessage: record.warningMessage ?? null,
            createdAt: taskTime,
            updatedAt: taskTime
          }
        });
      }
    }
  }

  private async purgeMockData() {
    const mockTaskIds = (
      await this.prisma.syncTask.findMany({
        where: { dataSource: "mock" },
        select: { id: true }
      })
    ).map((item) => item.id);

    if (mockTaskIds.length > 0) {
      const placeholders = mockTaskIds.map(() => "?").join(", ");
      await this.prisma.$executeRawUnsafe(
        `DELETE FROM sync_logs WHERE sync_task_id IN (${placeholders})`,
        ...mockTaskIds
      );
      await this.prisma.syncTask.deleteMany({
        where: { id: { in: mockTaskIds } }
      });
    }

    await this.prisma.video.deleteMany({
      where: {
        rawMetadataJson: {
          contains: "\"transcriptSource\":\"seed\""
        }
      }
    });
  }

  private async purgeUnreliableHistoricalSyncData() {
    const tasks = await this.prisma.syncTask.findMany({
      where: {
        warningMessage: {
          not: null
        },
        status: "partial",
        totalCount: 0,
        successCount: 0,
        failedCount: 0
      },
      select: {
        id: true,
        createdAt: true,
        updatedAt: true
      }
    });

    for (const task of tasks) {
      await this.prisma.video.deleteMany({
        where: {
          updatedAt: {
            gte: task.createdAt,
            lte: new Date(task.updatedAt.getTime() + 5 * 60 * 1000)
          }
        }
      });

      await this.prisma.$executeRawUnsafe(
        "DELETE FROM sync_logs WHERE sync_task_id = ?",
        task.id
      );
    }

    if (tasks.length > 0) {
      await this.prisma.syncTask.deleteMany({
        where: {
          id: {
            in: tasks.map((task) => task.id)
          }
        }
      });
    }
  }

  private async sanitizeStoredFolderMetadata() {
    const accounts = await this.prisma.platformAccount.findMany({
      select: {
        id: true,
        authMetadataJson: true
      }
    });

    for (const account of accounts) {
      const metadata = this.parseJsonRecord(account.authMetadataJson);
      const existingFolders = Array.isArray(metadata.knownFolders)
        ? metadata.knownFolders.filter((item): item is string => typeof item === "string")
        : [];
      const normalizedFolders = this.normalizeFolderNames(existingFolders);

      if (JSON.stringify(existingFolders) !== JSON.stringify(normalizedFolders)) {
        await this.prisma.platformAccount.update({
          where: { id: account.id },
          data: {
            authMetadataJson: JSON.stringify({
              ...metadata,
              knownFolders: normalizedFolders
            }),
            updatedAt: this.nowDate()
          }
        });
      }
    }

    const cards = await this.prisma.videoCard.findMany({
      select: {
        videoId: true,
        platformExtraJson: true
      }
    });

    for (const card of cards) {
      const originalPlatformExtra = this.parseObject(card.platformExtraJson);
      const sanitizedPlatformExtra = this.sanitizePlatformExtra(originalPlatformExtra);

      if (JSON.stringify(originalPlatformExtra) !== JSON.stringify(sanitizedPlatformExtra)) {
        await this.prisma.videoCard.update({
          where: { videoId: card.videoId },
          data: {
            platformExtraJson: JSON.stringify(sanitizedPlatformExtra),
            updatedAt: this.nowDate()
          }
        });
      }
    }
  }

  private async seedDefaultSettings() {
    const settings = cloneDemoSettings();

    for (const group of settings) {
      for (const item of group.items) {
        const value =
          item.key === SETTINGS_KEYS.localDbPath
            ? this.dbPath
            : item.key === SETTINGS_KEYS.storageStatePath
              ? this.defaultStorageStatePath
              : item.key === SETTINGS_KEYS.obsidianExportDir
                ? this.defaultObsidianExportDir
              : item.key === SETTINGS_KEYS.douyinOauthAuthFilePath
                ? this.defaultDouyinAuthFilePath
                : item.key === SETTINGS_KEYS.douyinOauthClientKey
                  ? this.normalizeNullableValue(process.env.DOUYIN_OAUTH_CLIENT_KEY) ?? item.value
                  : item.key === SETTINGS_KEYS.douyinOauthClientSecret
                    ? this.normalizeNullableValue(process.env.DOUYIN_OAUTH_CLIENT_SECRET) ??
                      item.value
                    : item.key === SETTINGS_KEYS.douyinOauthRedirectUri
                      ? this.normalizeNullableValue(process.env.DOUYIN_OAUTH_REDIRECT_URI) ??
                        item.value
                      : item.key === SETTINGS_KEYS.douyinOauthScope
                        ? this.normalizeNullableValue(process.env.DOUYIN_OAUTH_SCOPE) ?? item.value
              : item.value;

        await this.prisma.appSetting.upsert({
          where: { key: item.key },
          update: {},
          create: {
            key: item.key,
            value,
            updatedAt: this.nowDate()
          }
        });
      }
    }

    const sessionDefaults: Array<[string, string]> = [
      [SESSION_KEYS.isLoggedIn, "false"],
      [SESSION_KEYS.userId, DEFAULT_USER_ID],
      [SESSION_KEYS.username, cloneDemoSession().username ?? DEFAULT_USER_ID],
      [SESSION_KEYS.displayName, cloneDemoSession().displayName ?? "本地用户"],
      [SESSION_KEYS.avatarUrl, ""],
      [SESSION_KEYS.lastLoginAt, ""],
      [PLATFORM_SESSION_KEYS.douyinAccountName, ""],
      [PLATFORM_SESSION_KEYS.douyinLastAuthorizedAt, ""],
      [PLATFORM_SESSION_KEYS.douyinStorageStatePath, this.defaultStorageStatePath],
      [PLATFORM_SESSION_KEYS.douyinOauthAuthFilePath, this.defaultDouyinAuthFilePath],
      [PLATFORM_SESSION_KEYS.douyinOpenId, ""],
      [PLATFORM_SESSION_KEYS.douyinAccountAvatarUrl, ""]
    ];

    for (const [key, value] of sessionDefaults) {
      await this.prisma.appSetting.upsert({
        where: { key },
        update: {},
        create: {
          key,
          value,
          updatedAt: this.nowDate()
        }
      });
    }
  }

  private async syncManagedStorageSettings() {
    const managedPathSettings: Array<[string, string]> = [
      [SETTINGS_KEYS.localDbPath, this.dbPath],
      [SETTINGS_KEYS.storageStatePath, this.defaultStorageStatePath],
      [SETTINGS_KEYS.obsidianExportDir, this.defaultObsidianExportDir],
      [PLATFORM_SESSION_KEYS.douyinStorageStatePath, this.defaultStorageStatePath],
      [SETTINGS_KEYS.douyinOauthAuthFilePath, this.defaultDouyinAuthFilePath],
      [PLATFORM_SESSION_KEYS.douyinOauthAuthFilePath, this.defaultDouyinAuthFilePath]
    ];

    for (const [key, value] of managedPathSettings) {
      await this.setAppSetting(key, value);
    }
  }

  private async persistPlatformConnection(payload: {
    platform: PlatformId;
    accountName: string | null;
    authStatus: string;
    lastAuthorizedAt: string | null;
    authMode: "oauth" | "browser-session";
    authFilePath: string;
    storageStatePath: string;
    openId: string | null;
    accountAvatarUrl: string | null;
    authMetadata: Record<string, unknown>;
  }) {
    const now = this.nowDate();
    const existingAccount = await this.prisma.platformAccount.findFirst({
      where: {
        userId: DEFAULT_USER_ID,
        platform: payload.platform,
        platformAccountId: DEFAULT_PLATFORM_ACCOUNT_ID
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }]
    });
    const existingMetadata = this.parseJsonRecord(existingAccount?.authMetadataJson);
    const authMetadataJson = JSON.stringify({
      ...existingMetadata,
      ...payload.authMetadata,
      knownFolders: Array.isArray(existingMetadata.knownFolders)
        ? existingMetadata.knownFolders
        : []
    });

    if (existingAccount) {
      await this.prisma.platformAccount.update({
        where: {
          id: existingAccount.id
        },
        data: {
          accountName: payload.accountName,
          accountAvatar: payload.accountAvatarUrl,
          authStatus: payload.authStatus,
          authMetadataJson,
          updatedAt: now
        }
      });
    } else {
      await this.prisma.platformAccount.create({
        data: {
          id: DEFAULT_PLATFORM_ACCOUNT_ID,
          userId: DEFAULT_USER_ID,
          platform: payload.platform,
          platformAccountId: DEFAULT_PLATFORM_ACCOUNT_ID,
          accountName: payload.accountName,
          accountAvatar: payload.accountAvatarUrl,
          authStatus: payload.authStatus,
          authMetadataJson,
          lastSyncAt: null,
          createdAt: now,
          updatedAt: now
        }
      });
    }

    await this.setAppSetting(
      PLATFORM_SESSION_KEYS.douyinAccountName,
      payload.accountName ?? ""
    );
    await this.setAppSetting(
      PLATFORM_SESSION_KEYS.douyinLastAuthorizedAt,
      payload.lastAuthorizedAt ?? ""
    );
    await this.setAppSetting(
      PLATFORM_SESSION_KEYS.douyinStorageStatePath,
      payload.storageStatePath
    );
    await this.setAppSetting(
      PLATFORM_SESSION_KEYS.douyinOauthAuthFilePath,
      payload.authFilePath
    );
    await this.setAppSetting(SETTINGS_KEYS.douyinOauthAuthFilePath, payload.authFilePath);
    await this.setAppSetting(PLATFORM_SESSION_KEYS.douyinOpenId, payload.openId ?? "");
    await this.setAppSetting(
      PLATFORM_SESSION_KEYS.douyinAccountAvatarUrl,
      payload.accountAvatarUrl ?? ""
    );
  }

  private async replaceVideosForDate(_syncDate: string, videos: VideoInsight[]) {
    await this.insertVideos(videos);
  }

  private async insertVideos(videos: VideoInsight[]) {
    for (const video of videos) {
      const now = this.nowDate();
      const favoriteDate = normalizeCalendarDate(video.favoriteDate) || video.favoriteDate;
      const platformExtra = this.sanitizePlatformExtra(video.platformExtra);
      const favoritedAt =
        normalizeCalendarDate(video.favoriteDate) && video.favoriteTime
          ? `${favoriteDate} ${video.favoriteTime}`
          : video.favoritedAt;

      await this.prisma.video.upsert({
        where: { id: video.id },
        update: {
          platform: video.platform,
          platformAccountId: DEFAULT_PLATFORM_ACCOUNT_ID,
          contentType: video.contentType,
          title: video.title,
          authorName: video.authorName,
          videoUrl: video.videoUrl,
          coverUrl: video.coverUrl ?? null,
          durationSeconds: video.durationMinutes * 60,
          favoriteDate,
          favoriteTime: video.favoriteTime,
          rawMetadataJson: JSON.stringify({
            sourcePlatform: video.sourcePlatform,
            sourceUrl: video.sourceUrl,
            videoUrl: video.videoUrl,
            favoritedAt,
            syncedAt: video.syncedAt ?? this.formatDateTime(now),
            valueSummary: video.valueSummary,
            transcriptSource: video.transcriptSource ?? "seed"
          }),
          updatedAt: now
        },
        create: {
          id: video.id,
          userId: DEFAULT_USER_ID,
          platform: video.platform,
          platformAccountId: DEFAULT_PLATFORM_ACCOUNT_ID,
          contentType: video.contentType,
          platformVideoId: video.id,
          title: video.title,
          authorName: video.authorName,
          authorId: video.authorId ?? null,
          videoUrl: video.videoUrl,
          coverUrl: video.coverUrl ?? null,
          durationSeconds: video.durationMinutes * 60,
          publishedAt: null,
          favoriteDate,
          favoriteTime: video.favoriteTime,
          rawMetadataJson: JSON.stringify({
            sourcePlatform: video.sourcePlatform,
            sourceUrl: video.sourceUrl,
            videoUrl: video.videoUrl,
            favoritedAt,
            syncedAt: video.syncedAt ?? this.formatDateTime(now),
            valueSummary: video.valueSummary,
            transcriptSource: video.transcriptSource ?? "seed"
          }),
          createdAt: now,
          updatedAt: now
        }
      });

      await this.prisma.videoTranscript.upsert({
        where: { videoId: video.id },
        update: {
          transcriptSource: video.transcriptSource ?? "seed",
          transcriptText: video.rawTranscript ?? video.transcript,
          cleanedText: video.transcript,
          updatedAt: now
        },
        create: {
          id: `${video.id}-transcript`,
          videoId: video.id,
          transcriptSource: video.transcriptSource ?? "seed",
          transcriptText: video.rawTranscript ?? video.transcript,
          cleanedText: video.transcript,
          createdAt: now,
          updatedAt: now
        }
      });

      await this.prisma.videoCard.upsert({
        where: { videoId: video.id },
        update: {
          summaryShort: video.summaryShort,
          summaryDetailed: video.summaryDetailed,
          keyPointsJson: JSON.stringify(video.keyPoints),
          topicCategory: video.topicCategory,
          keywordsJson: JSON.stringify(video.keywords),
          suggestedTagsJson: JSON.stringify(video.suggestedTags),
          recommendedToReview: video.recommendedToReview,
          recommendedReason: video.recommendedReason,
          valueSummary: video.valueSummary,
          userNote: video.userNote,
          analysisStatus: video.analysisStatus,
          analysisError: video.analysisError ?? null,
          videoType: video.videoType ?? null,
          deepAnalysisJson: video.deepAnalysisAvailable
            ? JSON.stringify(this.buildDeepAnalysisSnapshot(video))
            : null,
          markdownExportPath: video.markdownExportPath ?? null,
          hasSteps: Boolean(video.steps?.length),
          platformExtraJson: JSON.stringify(platformExtra),
          updatedAt: now
        },
        create: {
          id: `${video.id}-card`,
          videoId: video.id,
          summaryShort: video.summaryShort,
          summaryDetailed: video.summaryDetailed,
          keyPointsJson: JSON.stringify(video.keyPoints),
          topicCategory: video.topicCategory,
          keywordsJson: JSON.stringify(video.keywords),
          suggestedTagsJson: JSON.stringify(video.suggestedTags),
          recommendedToReview: video.recommendedToReview,
          recommendedReason: video.recommendedReason,
          valueSummary: video.valueSummary,
          userNote: video.userNote,
          analysisStatus: video.analysisStatus,
          analysisError: video.analysisError ?? null,
          videoType: video.videoType ?? null,
          deepAnalysisJson: video.deepAnalysisAvailable
            ? JSON.stringify(this.buildDeepAnalysisSnapshot(video))
            : null,
          markdownExportPath: video.markdownExportPath ?? null,
          hasSteps: Boolean(video.steps?.length),
          platformExtraJson: JSON.stringify(platformExtra),
          createdAt: now,
          updatedAt: now
        }
      });
    }
  }

  private summarizeSync(videos: VideoInsight[], dataSource: SyncRecord["dataSource"]) {
    const successCount = videos.filter((item) => item.analysisStatus === "success").length;
    const failedCount = videos.filter((item) => item.analysisStatus === "failed").length;

    if (dataSource === "playwright" && successCount === 0 && failedCount === 0) {
      return {
        successCount,
        failedCount,
        status: "running" as SyncRecord["status"]
      };
    }

    return {
      successCount,
      failedCount,
      status: failedCount > 0 ? ("partial" as SyncRecord["status"]) : ("completed" as const)
    };
  }

  private buildTranscriptWarningMessage(summary: {
    totalCount: number;
    fallbackCount: number;
    asrAttempted: number;
    asrSucceeded: number;
    asrFailed: number;
    skippedMissingApiKey: number;
    skippedMissingMedia: number;
    skippedUnsupportedProvider: number;
  }) {
    const parts: string[] = [];

    if (summary.asrSucceeded > 0) {
      parts.push(`${summary.asrSucceeded}/${summary.asrAttempted} 条无字幕视频已通过 ASR 补全转写。`);
    }

    if (summary.skippedMissingApiKey > 0) {
      parts.push(
        `未配置 OpenAI API Key，${summary.skippedMissingApiKey} 条候选视频未执行 ASR。`
      );
    }

    if (summary.skippedMissingMedia > 0) {
      parts.push(`${summary.skippedMissingMedia} 条候选视频未拿到可转写媒体地址。`);
    }

    if (summary.skippedUnsupportedProvider > 0) {
      parts.push(`${summary.skippedUnsupportedProvider} 条候选视频的 ASR Provider 当前尚未支持。`);
    }

    if (summary.asrFailed > 0) {
      parts.push(`${summary.asrFailed} 条候选视频 ASR 失败，当前仍使用页面文本兜底。`);
    }

    if (summary.fallbackCount > 0) {
      parts.push(`${summary.fallbackCount}/${summary.totalCount} 条记录当前仍使用文本兜底转写。`);
    }

    return parts.length > 0 ? parts.join(" ") : null;
  }

  private buildAnalysisWarningMessage(summary: {
    totalCount: number;
    successCount: number;
    failedCount: number;
    skippedMissingApiKey: number;
    skippedEmptyTranscript: number;
    fallbackLocalCount: number;
  }) {
    const parts: string[] = [];

    if (summary.successCount > 0) {
      parts.push(`${summary.successCount}/${summary.totalCount} 条记录已生成结构化知识卡片。`);
    }

    if (summary.skippedMissingApiKey > 0) {
      parts.push(`未配置 OpenAI API Key，${summary.skippedMissingApiKey} 条记录暂未执行 LLM 分析。`);
    }

    if (summary.skippedEmptyTranscript > 0) {
      parts.push(`${summary.skippedEmptyTranscript} 条记录因转写文本过短暂未执行 LLM 分析。`);
    }

    if (summary.failedCount > 0) {
      parts.push(`${summary.failedCount} 条记录的 LLM 分析失败，当前保留错误状态。`);
    }

    if (summary.fallbackLocalCount > 0) {
      parts.push(`${summary.fallbackLocalCount} 条记录当前使用本地兜底分析结果。`);
    }

    return parts.length > 0 ? parts.join(" ") : null;
  }

  private joinMessages(...messages: Array<string | null | undefined>) {
    const parts = messages
      .map((message) => message?.trim())
      .filter((message): message is string => Boolean(message));

    return parts.length > 0 ? parts.join(" ") : null;
  }

  private async toScrapedVideos(
    items: DouyinFavoriteItem[],
    syncDate: string,
    storageStatePath: string,
    settings: Map<string, string>,
    taskId?: string
  ) {
    const asrConfig = this.resolveAsrConfig(settings);
    const llmConfig = this.resolveLlmConfig(settings);
    const transcriptSummary = {
      totalCount: items.length,
      fallbackCount: 0,
      asrAttempted: 0,
      asrSucceeded: 0,
      asrFailed: 0,
      skippedMissingApiKey: 0,
      skippedMissingMedia: 0,
      skippedUnsupportedProvider: 0
    };
    const analysisSummary = {
      totalCount: items.length,
      successCount: 0,
      failedCount: 0,
      skippedMissingApiKey: 0,
      skippedEmptyTranscript: 0,
      fallbackLocalCount: 0
    };
    const videos: VideoInsight[] = [];

    for (const [index, item] of items.entries()) {
      const excerpt = item.excerpt && item.excerpt !== item.title ? item.excerpt : item.title;
      let transcript = this.transcriptService.buildTranscript(item);

      if (this.shouldAttemptAsr(transcript.transcriptSource, asrConfig)) {
        transcriptSummary.asrAttempted += 1;

        const asrAttempt = await this.asrService.transcribeWithFallback(
          item,
          storageStatePath,
          asrConfig
        );

        if (asrAttempt.status === "success" && asrAttempt.result) {
          const builtTranscript = this.transcriptService.buildFromSource(
            item,
            asrAttempt.result.transcriptSource,
            asrAttempt.result.rawTranscript
          );

          if (builtTranscript) {
            transcript = builtTranscript;
            transcriptSummary.asrSucceeded += 1;
          } else {
            transcriptSummary.asrFailed += 1;
          }
        } else if (asrAttempt.status === "failed") {
          transcriptSummary.asrFailed += 1;
        } else if (asrAttempt.reason === "missing_api_key") {
          transcriptSummary.skippedMissingApiKey += 1;
        } else if (asrAttempt.reason === "missing_media_url") {
          transcriptSummary.skippedMissingMedia += 1;
        } else if (asrAttempt.reason === "unsupported_provider") {
          transcriptSummary.skippedUnsupportedProvider += 1;
        }
      }

      if (transcript.transcriptSource === "excerpt" || transcript.transcriptSource === "description") {
        transcriptSummary.fallbackCount += 1;
      }

      const transcriptStatusSummary =
        transcript.transcriptSource.startsWith("asr_")
          ? `已通过 ${transcript.transcriptSource.replace(/^asr_/, "")} 完成音频转写`
          : transcript.isFallback
        ? "当前使用页面文本兜底转写"
        : `已提取 ${transcript.transcriptSource} 文本`;
      const baseVideo: VideoInsight = {
        id: item.platformVideoId,
        platform: "douyin",
        sourcePlatform: "douyin",
        contentType: "video",
        title: item.title || `抖音收藏视频 ${item.platformVideoId.slice(-6)}`,
        authorName: item.authorName || "抖音作者",
        sourceUrl: item.videoUrl,
        favoriteDate: item.favoriteDate ?? syncDate,
        favoriteTime:
          item.favoriteTime ?? SCRAPED_TIME_SLOTS[index % SCRAPED_TIME_SLOTS.length] ?? "12:00",
        favoritedAt: `${item.favoriteDate ?? syncDate} ${
          item.favoriteTime ?? SCRAPED_TIME_SLOTS[index % SCRAPED_TIME_SLOTS.length] ?? "12:00"
        }`,
        syncedAt: this.formatDateTime(this.nowDate()),
        durationMinutes: 1,
        topicCategory: "待分类",
        keywords: ["待分析", "抖音收藏"],
        suggestedTags: ["Playwright 抓取", "待转写", item.source],
        recommendedToReview: false,
        recommendedReason: "已完成收藏同步，等待字幕 / ASR 与 LLM 分析链路。",
        analysisStatus: "queued",
        transcriptSource: transcript.transcriptSource,
        summaryShort: "已抓取抖音收藏元数据，等待进入后台分析队列。",
        summaryDetailed: `当前已同步标题、作者与链接。抓取来源：${item.source}。${transcriptStatusSummary}。页面可见文本：${excerpt}`,
        keyPoints: [
          "已同步收藏视频的标题与链接",
          item.favoriteDate
            ? `已识别收藏日期为 ${item.favoriteDate}${item.favoriteTime ? ` ${item.favoriteTime}` : ""}`
            : "当前未识别到可靠收藏日期，先按所选日期归档",
          transcriptStatusSummary,
          "当前阶段仅完成收藏元数据抓取",
          "下一步将接入转写、摘要与主题分类"
        ],
        valueSummary: "当前链路已从静态 mock 前进到真实登录与收藏抓取，后续继续补齐理解层。",
        transcript: transcript.cleanedTranscript,
        rawTranscript: transcript.rawTranscript,
        videoUrl: item.mediaUrlCandidates[0] || item.videoUrl,
        userNote: "",
        platformExtra: {
          收藏来源: "抖音收藏",
          抓取路径: item.source,
          转写来源: transcript.transcriptSource
        }
      };
      const analyzedVideo = await this.analyzeVideoInsight(baseVideo, llmConfig);

      if (taskId) {
        await this.appendSyncLog(
          taskId,
          analyzedVideo.analysisStatus === "success" ? "info" : "warning",
          "analyze",
          `${analyzedVideo.title} -> ${analyzedVideo.analysisStatus} (${analyzedVideo.topicCategory})`
        );
      }

      if (analyzedVideo.analysisStatus === "success") {
        analysisSummary.successCount += 1;
      } else if (analyzedVideo.analysisStatus === "failed") {
        analysisSummary.failedCount += 1;
      } else if (analyzedVideo.analysisError === "missing_api_key") {
        analysisSummary.skippedMissingApiKey += 1;
      } else {
        analysisSummary.skippedEmptyTranscript += 1;
      }

      if (analyzedVideo.suggestedTags.includes("本地兜底")) {
        analysisSummary.fallbackLocalCount += 1;
      }

      videos.push(analyzedVideo);
    }

    return {
      videos,
      transcriptSummary,
      analysisSummary
    };
  }

  private resolveAsrConfig(settings: Map<string, string>): AsrConfig {
    const transcriptStrategy =
      settings.get("transcript_strategy") ||
      process.env.TRANSCRIPT_STRATEGY ||
      "subtitle-first";
    const provider =
      settings.get(SETTINGS_KEYS.transcriptProvider) ||
      process.env.TRANSCRIPT_PROVIDER ||
      "openai_compatible";
    const model = this.resolveMigratedSetting(
      settings,
      SETTINGS_KEYS.transcriptModel,
      ["whisper_provider"],
      process.env.TRANSCRIPT_MODEL || process.env.ASR_PROVIDER || "whisper-1"
    );
    const apiBase = this.resolveMigratedSetting(
      settings,
      SETTINGS_KEYS.transcriptApiBase,
      ["llm_api_base"],
      process.env.TRANSCRIPT_API_BASE || process.env.OPENAI_API_BASE || "https://api.openai.com/v1"
    );
    const apiKey =
      this.normalizeNullableValue(settings.get(SETTINGS_KEYS.transcriptApiKey)) ||
      this.normalizeNullableValue(settings.get("openai_api_key")) ||
      this.normalizeNullableValue(process.env.TRANSCRIPT_API_KEY) ||
      this.normalizeNullableValue(process.env.OPENAI_API_KEY);

    return {
      provider,
      strategy: transcriptStrategy,
      model,
      apiBase,
      apiKey,
      requestTimeoutMs: 120_000,
      maxFileBytes: 24 * 1024 * 1024
    };
  }

  private resolveLlmConfig(settings: Map<string, string>): KnowledgeAnalysisConfig {
    return {
      provider:
        settings.get(SETTINGS_KEYS.analysisProvider) ||
        process.env.ANALYSIS_PROVIDER ||
        "openai_compatible",
      model: this.resolveMigratedSetting(
        settings,
        SETTINGS_KEYS.analysisModel,
        ["llm_model"],
        process.env.ANALYSIS_MODEL || process.env.LLM_MODEL || "gpt-5.2"
      ),
      apiBase: this.resolveMigratedSetting(
        settings,
        SETTINGS_KEYS.analysisApiBase,
        ["llm_api_base"],
        process.env.ANALYSIS_API_BASE || process.env.OPENAI_API_BASE || "https://api.openai.com/v1"
      ),
      apiKey:
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.analysisApiKey)) ||
        this.normalizeNullableValue(settings.get("openai_api_key")) ||
        this.normalizeNullableValue(process.env.ANALYSIS_API_KEY) ||
        this.normalizeNullableValue(process.env.OPENAI_API_KEY),
      requestTimeoutMs: 120_000,
      maxOutputTokens: 1_200
    };
  }

  private resolveVideoAnalysisConfig(settings: Map<string, string>): VideoAnalysisConfig {
    const analysisConfig = this.resolveLlmConfig(settings);
    const defaultCompatibleApiBase =
      process.env.OPENAI_API_BASE || "https://api.openai.com/v1";
    const defaultVisionModel = "gpt-5.2";
    const resolvedVisionApiBase = this.resolveMigratedSetting(
      settings,
      SETTINGS_KEYS.visionApiBase,
      ["llm_api_base"],
      process.env.VISION_API_BASE || defaultCompatibleApiBase
    );
    const resolvedVisionFastModel = this.resolveMigratedSetting(
      settings,
      SETTINGS_KEYS.visionFastModel,
      [SETTINGS_KEYS.videoAnalysisFastModel],
      process.env.VISION_FAST_MODEL || process.env.VIDEO_ANALYSIS_FAST_MODEL || defaultVisionModel
    );
    const resolvedVisionQualityModel = this.resolveMigratedSetting(
      settings,
      SETTINGS_KEYS.visionQualityModel,
      [SETTINGS_KEYS.videoAnalysisQualityModel],
      process.env.VISION_QUALITY_MODEL ||
        process.env.VIDEO_ANALYSIS_QUALITY_MODEL ||
        defaultVisionModel
    );

    return {
      defaultPreset:
        settings.get(SETTINGS_KEYS.videoAnalysisDefaultPreset) === "quality"
          ? "quality"
          : "fast",
      defaultIncludeScreenshots: this.parseBooleanSetting(
        settings.get(SETTINGS_KEYS.videoAnalysisDefaultIncludeScreenshots),
        true
      ),
      defaultExportMarkdown: this.parseBooleanSetting(
        settings.get(SETTINGS_KEYS.videoAnalysisDefaultExportMarkdown),
        false
      ),
      visionProvider:
        settings.get(SETTINGS_KEYS.visionProvider) ||
        process.env.VISION_PROVIDER ||
        "openai_compatible",
      visionApiBase:
        resolvedVisionApiBase === defaultCompatibleApiBase &&
        analysisConfig.apiBase !== defaultCompatibleApiBase
          ? analysisConfig.apiBase
          : resolvedVisionApiBase,
      visionApiKey:
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.visionApiKey)) ||
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.analysisApiKey)) ||
        this.normalizeNullableValue(settings.get("openai_api_key")) ||
        this.normalizeNullableValue(process.env.VISION_API_KEY) ||
        this.normalizeNullableValue(process.env.ANALYSIS_API_KEY) ||
        this.normalizeNullableValue(process.env.OPENAI_API_KEY),
      visionFastModel:
        resolvedVisionFastModel === defaultVisionModel && analysisConfig.model !== defaultVisionModel
          ? analysisConfig.model
          : resolvedVisionFastModel,
      visionQualityModel:
        resolvedVisionQualityModel === defaultVisionModel &&
        analysisConfig.model !== defaultVisionModel
          ? analysisConfig.model
          : resolvedVisionQualityModel,
      analysisProvider: analysisConfig.provider,
      analysisApiBase: analysisConfig.apiBase,
      analysisApiKey: analysisConfig.apiKey,
      analysisModel: analysisConfig.model,
      fastFrameCount: this.parseIntegerSetting(
        settings.get(SETTINGS_KEYS.videoAnalysisFastFrameCount),
        6
      ),
      qualityFrameCount: this.parseIntegerSetting(
        settings.get(SETTINGS_KEYS.videoAnalysisQualityFrameCount),
        12
      ),
      ffmpegPath:
        settings.get(SETTINGS_KEYS.ffmpegPath) || process.env.FFMPEG_PATH || "ffmpeg",
      obsidianExportDir:
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.obsidianExportDir)) ||
        this.normalizeNullableValue(process.env.OBSIDIAN_EXPORT_DIR) ||
        this.defaultObsidianExportDir,
      requestTimeoutMs: 180_000,
      maxVideoBytes: 256 * 1024 * 1024
    };
  }

  private resolveReanalyzeContentOptions(
    options: ReanalyzeContentOptions,
    config: VideoAnalysisConfig
  ): ResolvedVideoAnalysisOptions {
    const preset =
      options.preset && options.preset !== "default" ? options.preset : config.defaultPreset;

    return {
      preset,
      includeScreenshots: options.includeScreenshots ?? config.defaultIncludeScreenshots,
      exportMarkdown: options.exportMarkdown ?? config.defaultExportMarkdown,
      frameCount: preset === "quality" ? config.qualityFrameCount : config.fastFrameCount
    };
  }

  private resolveVideoVisionConfig(
    config: VideoAnalysisConfig,
    options: ResolvedVideoAnalysisOptions
  ): VideoVisionConfig {
    return {
      provider: config.visionProvider,
      apiBase: config.visionApiBase,
      apiKey: config.visionApiKey,
      model: options.preset === "quality" ? config.visionQualityModel : config.visionFastModel,
      requestTimeoutMs: config.requestTimeoutMs,
      maxOutputTokens: 400
    };
  }

  private resolveVideoDeepAnalysisConfig(
    config: VideoAnalysisConfig,
    options: ResolvedVideoAnalysisOptions
  ): VideoDeepAnalysisConfig {
    return {
      provider: config.analysisProvider,
      apiBase: config.analysisApiBase,
      apiKey: config.analysisApiKey,
      model: config.analysisModel,
      requestTimeoutMs: config.requestTimeoutMs,
      maxOutputTokens: 1_600
    };
  }

  private assertVideoAnalysisReady(videoAnalysisConfig: VideoAnalysisConfig) {
    if (!videoAnalysisConfig.analysisApiKey) {
      throw new VideoAnalysisError(
        "missing_api_key",
        "未配置总结模型 API Key，无法执行结构化视频分析。请先填写 analysis_api_key。"
      );
    }

    if (!videoAnalysisConfig.visionApiKey) {
      throw new VideoAnalysisError(
        "missing_api_key",
        "未配置视觉模型 API Key，无法执行关键帧理解。请先填写 vision_api_key。"
      );
    }

    if (!videoAnalysisConfig.analysisApiKey) {
      throw new VideoAnalysisError(
        "missing_api_key",
        "未配置 OpenAI API Key，无法执行深度视频分析。请先在设置页补充 openai_api_key。"
      );
    }

    if (!this.normalizeNullableValue(videoAnalysisConfig.ffmpegPath)) {
      throw new VideoAnalysisError(
        "missing_ffmpeg",
        "未找到 FFmpeg。请在设置页的“视频理解设置”中填写 ffmpeg_path，或将 ffmpeg 加入系统 PATH。"
      );
    }
  }

  private async prepareVideoPipelineSource(
    video: Prisma.VideoGetPayload<{
      include: {
        transcript: true;
        card: true;
      };
    }>,
    currentInsight: VideoInsight,
    runId: string,
    settings: Map<string, string>,
    videoAnalysisConfig: VideoAnalysisConfig,
    options: ResolvedVideoAnalysisOptions
  ): Promise<VideoPipelineSource> {
    const runDir = this.resolveVideoAnalysisRunDir(video.id, runId);
    const candidateUrls = await this.resolvePlayableCandidateUrls(
      video,
      currentInsight,
      settings,
      runDir
    );
    const cachedVideo = await this.videoMediaCacheService.cacheVideo({
      outputDir: runDir,
      storageStatePath: this.resolveStorageStatePathFromSettings(settings),
      candidateUrls,
      requestTimeoutMs: videoAnalysisConfig.requestTimeoutMs,
      maxFileBytes: videoAnalysisConfig.maxVideoBytes
    });
    const frameResult = await this.videoFrameService.extractAudioAndFrames({
      ffmpegPath: videoAnalysisConfig.ffmpegPath,
      sourcePath: cachedVideo.sourcePath,
      outputDir: runDir,
      durationSeconds: Math.max(video.durationSeconds ?? currentInsight.durationMinutes * 60, 1),
      desiredFrameCount: options.frameCount
    });
    const selectedFrames = await this.frameSelectionService.selectFrames(
      frameResult.frames,
      options.frameCount
    );
    const frameAnalyses = await this.videoVisionService.analyzeFrames(
      {
        title: currentInsight.title,
        authorName: currentInsight.authorName,
        frames: selectedFrames
      },
      this.resolveVideoVisionConfig(videoAnalysisConfig, options)
    );

    await this.prisma.videoAnalysisRun.update({
      where: { id: runId },
      data: {
        sourceVideoPath: cachedVideo.sourcePath,
        audioPath: frameResult.audioPath,
        updatedAt: this.nowDate()
      }
    });

    return {
      sourcePath: cachedVideo.sourcePath,
      audioPath: frameResult.audioPath,
      mediaUrlUsed: cachedVideo.mediaUrlUsed,
      frameAnalyses
    };
  }

  private resolveVideoAnalysisRunDir(videoId: string, runId: string) {
    return path.join(this.storageRoot, "video-analysis", videoId, runId);
  }

  private resolveVideoCandidateUrls(
    video: Prisma.VideoGetPayload<{
      include: {
        transcript: true;
        card: true;
      };
    }>,
    currentInsight: VideoInsight
  ) {
    const metadata = this.parseJsonRecord(video.rawMetadataJson);
    const metadataCandidates = [
      metadata.videoUrl,
      metadata.sourceUrl,
      ...(Array.isArray(metadata.mediaUrlCandidates) ? metadata.mediaUrlCandidates : []),
      ...(Array.isArray(metadata.videoUrlCandidates) ? metadata.videoUrlCandidates : [])
    ];

    return Array.from(
      new Set(
        [video.videoUrl, currentInsight.videoUrl, ...metadataCandidates]
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
  }

  private async resolvePlayableCandidateUrls(
    video: Prisma.VideoGetPayload<{
      include: {
        transcript: true;
        card: true;
      };
    }>,
    currentInsight: VideoInsight,
    settings: Map<string, string>,
    runDir: string
  ) {
    const candidateUrls = this.resolveVideoCandidateUrls(video, currentInsight);
    const shareUrl = candidateUrls.find((item) => /douyin\.com\/(video|share\/video)\//i.test(item));

    if (!shareUrl) {
      const directMediaUrls = candidateUrls.filter((item) => this.isDirectMediaUrl(item));

      if (directMediaUrls.length > 0) {
        return candidateUrls;
      }

      return candidateUrls;
    }

    const resolved = await this.favoritesScraper.resolveVideoByUrl(
      this.resolveStorageStatePathFromSettings(settings),
      shareUrl,
      path.join(runDir, "resolve-share"),
      {
        headless: true
      }
    );

    if (!resolved || resolved.mediaUrlCandidates.length === 0) {
      const directMediaUrls = candidateUrls.filter((item) => this.isDirectMediaUrl(item));

      if (directMediaUrls.length > 0) {
        return candidateUrls;
      }

      throw new VideoAnalysisError(
        "video_download_failed",
        "视频下载失败，未能从分享页解析到真实视频地址。请确认该视频仍可访问，或先重新同步这条收藏。"
      );
    }

    const mergedCandidates = Array.from(new Set([...resolved.mediaUrlCandidates, ...candidateUrls]));
    const metadata = this.parseJsonRecord(video.rawMetadataJson);

    await this.prisma.video.update({
      where: { id: video.id },
      data: {
        videoUrl: resolved.mediaUrlCandidates[0],
        rawMetadataJson: JSON.stringify({
          ...metadata,
          sourceUrl: metadata.sourceUrl ?? currentInsight.sourceUrl,
          videoUrl: resolved.mediaUrlCandidates[0],
          mediaUrlCandidates: mergedCandidates,
          chapterCandidates: resolved.chapterCandidates
        }),
        updatedAt: this.nowDate()
      }
    });

    return mergedCandidates;
  }

  private isDirectMediaUrl(value: string) {
    const normalized = value.toLowerCase();

    return (
      /\.(mp4|mov|m4v|webm)(\?|$)/i.test(normalized) ||
      normalized.includes("video/tos") ||
      normalized.includes("/play/") ||
      normalized.includes("playwm")
    );
  }

  private applyDeepAnalysisFallbacks(
    deepAnalysis: DeepAnalysisResult,
    rawMetadataJson: string | null | undefined
  ): DeepAnalysisResult {
    if (deepAnalysis.steps.length > 0 || !["demo", "screencast"].includes(deepAnalysis.videoType)) {
      return deepAnalysis;
    }

    const metadata = this.parseJsonRecord(rawMetadataJson);
    const chapterCandidates = Array.isArray(metadata.chapterCandidates)
      ? metadata.chapterCandidates
      : [];
    const fallbackSteps = chapterCandidates
      .map((item) => {
        if (!item || typeof item !== "object") {
          return null;
        }

        const title =
          typeof item.title === "string"
            ? item.title.trim()
            : typeof item.desc === "string"
              ? item.desc.trim()
              : "";
        const description =
          typeof item.description === "string"
            ? item.description.trim()
            : typeof item.detail === "string"
              ? item.detail.trim()
              : "";
        const timestampMs = Number(
          (item as { timestampMs?: unknown; timestamp_ms?: unknown }).timestampMs ??
            (item as { timestampMs?: unknown; timestamp_ms?: unknown }).timestamp_ms ??
            0
        );

        if (!title || !Number.isFinite(timestampMs)) {
          return null;
        }

        return {
          title,
          description,
          timestampMs: Math.max(0, Math.round(timestampMs))
        };
      })
      .filter((item): item is DeepAnalysisResult["steps"][number] => item !== null)
      .slice(0, 8);

    if (fallbackSteps.length === 0) {
      return deepAnalysis;
    }

    return {
      ...deepAnalysis,
      steps: fallbackSteps
    };
  }

  private applyDeepAnalysisToInsight(
    currentInsight: VideoInsight,
    deepAnalysis: DeepAnalysisResult,
    transcriptText: string,
    transcriptSource: string
  ): VideoInsight {
    return {
      ...currentInsight,
      transcript: transcriptText,
      rawTranscript: transcriptText,
      transcriptSource,
      topicCategory: deepAnalysis.topicCategory,
      summaryShort: deepAnalysis.summaryShort,
      summaryDetailed: deepAnalysis.summaryDetailed,
      keyPoints: deepAnalysis.keyPoints,
      valueSummary: deepAnalysis.valueSummary,
      recommendedToReview: deepAnalysis.recommendedToReview,
      recommendedReason: deepAnalysis.recommendedReason,
      keywords: deepAnalysis.keywords,
      suggestedTags: deepAnalysis.suggestedTags,
      videoType: deepAnalysis.videoType,
      steps: deepAnalysis.steps,
      keyScreenshots: deepAnalysis.keyScreenshots,
      deepAnalysisAvailable: true,
      analysisStatus: "success",
      analysisError: undefined
    };
  }

  private async persistDeepAnalysisResult(payload: {
    contentId: string;
    runId: string;
    transcriptText: string;
    transcriptSource: string;
    deepAnalysis: DeepAnalysisResult;
    frameAnalyses: VideoFrameAnalysis[];
    sourcePath: string;
    audioPath: string;
    markdownPath: string | null;
  }) {
    const now = this.nowDate();

    await this.prisma.videoTranscript.update({
      where: { videoId: payload.contentId },
      data: {
        transcriptSource: payload.transcriptSource,
        transcriptText: payload.transcriptText,
        cleanedText: payload.transcriptText,
        updatedAt: now
      }
    });
    await this.prisma.videoCard.update({
      where: { videoId: payload.contentId },
      data: {
        summaryShort: payload.deepAnalysis.summaryShort,
        summaryDetailed: payload.deepAnalysis.summaryDetailed,
        keyPointsJson: JSON.stringify(payload.deepAnalysis.keyPoints),
        topicCategory: payload.deepAnalysis.topicCategory,
        keywordsJson: JSON.stringify(payload.deepAnalysis.keywords),
        suggestedTagsJson: JSON.stringify(payload.deepAnalysis.suggestedTags),
        recommendedToReview: payload.deepAnalysis.recommendedToReview,
        recommendedReason: payload.deepAnalysis.recommendedReason,
        valueSummary: payload.deepAnalysis.valueSummary,
        analysisStatus: "success",
        analysisError: null,
        videoType: payload.deepAnalysis.videoType,
        deepAnalysisJson: JSON.stringify(payload.deepAnalysis),
        markdownExportPath: payload.markdownPath,
        hasSteps: payload.deepAnalysis.steps.length > 0,
        updatedAt: now
      }
    });
    await this.prisma.videoKeyframe.createMany({
      data: payload.frameAnalyses.map((frame, index) => ({
        id: `${payload.runId}-frame-${index + 1}`,
        videoId: payload.contentId,
        runId: payload.runId,
        timestampMs: frame.timestampMs,
        imagePath: frame.filePath,
        visibleText: frame.visibleText,
        frameSummary: frame.frameSummary,
        frameType: frame.frameType,
        importanceScore: frame.importanceScore,
        createdAt: now,
        updatedAt: now
      }))
    });
    await this.prisma.videoAnalysisRun.update({
      where: { id: payload.runId },
      data: {
        status: "success",
        errorMessage: null,
        sourceVideoPath: payload.sourcePath,
        audioPath: payload.audioPath,
        notePath: payload.markdownPath,
        updatedAt: now
      }
    });
  }

  private buildDeepAnalysisSnapshot(video: Pick<
    VideoInsight,
    | "videoType"
    | "topicCategory"
    | "summaryShort"
    | "summaryDetailed"
    | "keyPoints"
    | "valueSummary"
    | "recommendedToReview"
    | "recommendedReason"
    | "keywords"
    | "suggestedTags"
    | "steps"
    | "keyScreenshots"
  >): DeepAnalysisResult {
    return {
      videoType: video.videoType ?? "opinion",
      topicCategory: video.topicCategory,
      summaryShort: video.summaryShort,
      summaryDetailed: video.summaryDetailed,
      keyPoints: video.keyPoints,
      valueSummary: video.valueSummary,
      recommendedToReview: video.recommendedToReview,
      recommendedReason: video.recommendedReason,
      keywords: video.keywords,
      suggestedTags: video.suggestedTags,
      steps: video.steps ?? [],
      keyScreenshots: video.keyScreenshots ?? []
    };
  }

  private parseDeepAnalysisResult(value: string | null | undefined): DeepAnalysisResult | null {
    if (!value) {
      return null;
    }

    try {
      const parsed = JSON.parse(value) as DeepAnalysisResult;

      if (!parsed || typeof parsed !== "object") {
        return null;
      }

      return {
        videoType: (parsed.videoType as VideoType) ?? "opinion",
        topicCategory: parsed.topicCategory ?? "其他",
        summaryShort: parsed.summaryShort ?? "",
        summaryDetailed: parsed.summaryDetailed ?? "",
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
        valueSummary: parsed.valueSummary ?? "",
        recommendedToReview: Boolean(parsed.recommendedToReview),
        recommendedReason: parsed.recommendedReason ?? "",
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
        suggestedTags: Array.isArray(parsed.suggestedTags) ? parsed.suggestedTags : [],
        steps: Array.isArray(parsed.steps) ? parsed.steps : [],
        keyScreenshots: Array.isArray(parsed.keyScreenshots) ? parsed.keyScreenshots : []
      };
    } catch {
      return null;
    }
  }

  private parseBooleanSetting(value: string | undefined, fallbackValue: boolean) {
    const normalized = this.normalizeNullableValue(value)?.toLowerCase();

    if (normalized === "true") {
      return true;
    }

    if (normalized === "false") {
      return false;
    }

    return fallbackValue;
  }

  private parseIntegerSetting(value: string | undefined, fallbackValue: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallbackValue;
  }

  private resolveMigratedSetting(
    settings: Map<string, string>,
    primaryKey: string,
    fallbackKeys: string[],
    defaultValue: string
  ) {
    const primaryValue = this.normalizeNullableValue(settings.get(primaryKey));

    if (primaryValue && primaryValue !== defaultValue) {
      return primaryValue;
    }

    for (const fallbackKey of fallbackKeys) {
      const fallbackValue = this.normalizeNullableValue(settings.get(fallbackKey));

      if (fallbackValue) {
        return fallbackValue;
      }
    }

    return primaryValue || defaultValue;
  }

  private async analyzeVideoInsight(
    video: VideoInsight,
    config: KnowledgeAnalysisConfig,
    knownFolders: string[] = []
  ): Promise<VideoInsight> {
    const transcriptText = video.transcript.trim();
    const existingFolderName = this.getFolderName(video);
    const resolvedKnownFolders = this.normalizeFolderNames([
      ...knownFolders,
      existingFolderName
    ]);
    const applyFolderClassification = (
      nextVideo: VideoInsight,
      candidateFolderName?: string,
      folderSource: "platform" | "classified" = "classified"
    ) => {
      const resolvedFolderName =
        existingFolderName ||
        normalizeFolderName(candidateFolderName) ||
        this.matchFolderToInsight(nextVideo, resolvedKnownFolders) ||
        "";

      if (!resolvedFolderName) {
        return nextVideo;
      }

      return {
        ...nextVideo,
        platformExtra: {
          ...(nextVideo.platformExtra ?? {}),
          folderName: resolvedFolderName,
          folder_name: resolvedFolderName,
          收藏夹: resolvedFolderName,
          folderSource: existingFolderName ? "platform" : folderSource
        }
      };
    };
    const buildFallback = (reason: string) => {
      const fallback = this.localKnowledgeService.analyze({
        title: video.title,
        authorName: video.authorName,
        transcript: transcriptText || `${video.title} ${video.summaryDetailed}`,
        favoriteDate: video.favoriteDate,
        favoriteTime: video.favoriteTime,
        sourcePlatform: video.sourcePlatform,
        knownFolders: resolvedKnownFolders
      });

      return applyFolderClassification({
        ...video,
        summaryShort: fallback.summaryShort || video.summaryShort,
        summaryDetailed: fallback.summaryDetailed || video.summaryDetailed,
        keyPoints: fallback.keyPoints.length > 0 ? fallback.keyPoints : video.keyPoints,
        topicCategory: fallback.topicCategory || video.topicCategory,
        keywords: fallback.keywords.length > 0 ? fallback.keywords : video.keywords,
        suggestedTags: Array.from(
          new Set([...(fallback.suggestedTags.length > 0 ? fallback.suggestedTags : video.suggestedTags), "本地兜底"])
        ),
        recommendedToReview: fallback.recommendedToReview,
        recommendedReason:
          `${fallback.recommendedReason} 当前原因：${reason}`.trim() || video.recommendedReason,
        valueSummary: fallback.valueSummary || video.valueSummary,
        analysisStatus: "success" as const,
        analysisError: undefined
      }, fallback.folderName, "classified");
    };

    if (transcriptText.length < 24) {
      return buildFallback("transcript_too_short");
    }

    const analysisInput: KnowledgeAnalysisInput = {
      title: video.title,
      authorName: video.authorName,
      transcript: transcriptText,
      favoriteDate: video.favoriteDate,
      favoriteTime: video.favoriteTime,
      sourcePlatform: video.sourcePlatform,
      knownFolders: resolvedKnownFolders
    };
    const attempt = await withRetry(
      async () => {
        const result = await this.knowledgeService.analyze(analysisInput, config);

        if (result.status === "failed") {
          throw new Error(result.reason);
        }

        return result;
      },
      {
        retries: 1,
        delayMs: 1_000
      }
    ).catch((error) => ({
      status: "failed" as const,
      reason: error instanceof Error ? error.message : "llm_unknown_error"
    }));

    if (attempt.status === "success" && attempt.result) {
      return applyFolderClassification({
        ...video,
        summaryShort: attempt.result.summaryShort || video.summaryShort,
        summaryDetailed: attempt.result.summaryDetailed || video.summaryDetailed,
        keyPoints: attempt.result.keyPoints.length > 0 ? attempt.result.keyPoints : video.keyPoints,
        topicCategory: attempt.result.topicCategory || video.topicCategory,
        keywords: attempt.result.keywords.length > 0 ? attempt.result.keywords : video.keywords,
        suggestedTags:
          attempt.result.suggestedTags.length > 0
            ? attempt.result.suggestedTags
            : video.suggestedTags,
        recommendedToReview: attempt.result.recommendedToReview,
        recommendedReason: attempt.result.recommendedReason || video.recommendedReason,
        valueSummary: attempt.result.valueSummary || video.valueSummary,
        analysisStatus: "success",
        analysisError: undefined
      }, attempt.result.folderName, "classified");
    }

    if (attempt.status === "skipped") {
      return buildFallback(attempt.reason);
    }

    return buildFallback(attempt.reason);
  }

  private shouldAttemptAsr(transcriptSource: string | undefined, config: AsrConfig) {
    if (config.strategy === "subtitle-only") {
      return false;
    }

    if (config.strategy === "asr-only") {
      return true;
    }

    return transcriptSource === "description" || transcriptSource === "excerpt";
  }

  private getFolderName(video: Pick<VideoInsight, "platformExtra">) {
    return getFolderNameFromPlatformExtra(video.platformExtra);
  }

  private normalizeFolderNames(folderNames: Array<string | null | undefined>) {
    return Array.from(
      new Set(folderNames.map((folderName) => normalizeFolderName(folderName)).filter(Boolean))
    );
  }

  private matchKnownFolderFromText(text: string, folderNames: string[]) {
    const normalizedText = normalizeInlineText(text).toLowerCase();

    if (!normalizedText) {
      return "";
    }

    let bestFolderName = "";
    let bestScore = 0;

    for (const folderName of this.normalizeFolderNames(folderNames)) {
      const normalizedFolderName = folderName.toLowerCase();
      let score = 0;

      if (normalizedText.includes(normalizedFolderName)) {
        score += 8;
      }

      if (/(paper|论文|文献|research)/i.test(folderName) && /(paper|论文|文献|research)/i.test(normalizedText)) {
        score += 5;
      }

      if (/(工作|找工作|求职|面试|招聘|job|career)/i.test(folderName) && /(工作|求职|面试|招聘|简历|job|career)/i.test(normalizedText)) {
        score += 5;
      }

      if (/(ai|agent|模型|人工智能|prompt)/i.test(folderName) && /(ai|agent|模型|人工智能|prompt)/i.test(normalizedText)) {
        score += 5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestFolderName = folderName;
      }
    }

    return bestScore > 0 ? bestFolderName : "";
  }

  private matchFolderToInsight(video: VideoInsight, folderNames: string[]) {
    return this.matchKnownFolderFromText(
      [
        video.title,
        video.topicCategory,
        video.summaryShort,
        video.summaryDetailed,
        video.valueSummary,
        video.keywords.join(" "),
        video.suggestedTags.join(" "),
        video.transcript
      ].join(" "),
      folderNames
    );
  }

  private async getKnownPlatformFolderNames(
    platform: PlatformId,
    extraFolderNames: Array<string | null | undefined> = []
  ) {
    const account = await this.prisma.platformAccount.findFirst({
      where: {
        userId: DEFAULT_USER_ID,
        platform,
        platformAccountId: DEFAULT_PLATFORM_ACCOUNT_ID
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }]
    });
    const metadata = this.parseJsonRecord(account?.authMetadataJson);
    const metadataFolders = Array.isArray(metadata.knownFolders)
      ? metadata.knownFolders.filter((item): item is string => typeof item === "string")
      : [];
    const contentItems = await this.listContent({ platform });
    const contentFolders = contentItems.map((item) => this.getFolderName(item));

    return this.normalizeFolderNames([
      ...metadataFolders,
      ...contentFolders,
      ...extraFolderNames
    ]);
  }

  private async persistKnownPlatformFolders(
    platform: PlatformId,
    folderNames: Array<string | null | undefined>
  ) {
    const normalizedFolders = this.normalizeFolderNames(folderNames);

    if (normalizedFolders.length === 0) {
      return;
    }

    const account = await this.prisma.platformAccount.findFirst({
      where: {
        userId: DEFAULT_USER_ID,
        platform,
        platformAccountId: DEFAULT_PLATFORM_ACCOUNT_ID
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }]
    });

    if (!account) {
      return;
    }

    const metadata = this.parseJsonRecord(account.authMetadataJson);
    const existingFolders = Array.isArray(metadata.knownFolders)
      ? metadata.knownFolders.filter((item): item is string => typeof item === "string")
      : [];

    await this.prisma.platformAccount.update({
      where: { id: account.id },
      data: {
        authMetadataJson: JSON.stringify({
          ...metadata,
          knownFolders: this.normalizeFolderNames([...existingFolders, ...normalizedFolders]),
          foldersUpdatedAt: this.formatDateTime(this.nowDate())
        }),
        updatedAt: this.nowDate()
      }
    });
  }

  private buildVideoWhere(filters: VideoFilters): Prisma.VideoWhereInput | undefined {
    const clauses: Prisma.VideoWhereInput[] = [];

    if (filters.syncDate) {
      const syncDateCandidates = buildCalendarDateCandidates(filters.syncDate);

      clauses.push({
        OR: syncDateCandidates.flatMap((value) => [
          { favoriteDate: value },
          { favoriteDate: { startsWith: value } }
        ])
      });
    }

    if (filters.platform && filters.platform !== "all") {
      clauses.push({ platform: filters.platform });
    }

    if (filters.topic && filters.topic !== "全部") {
      clauses.push({
        card: {
          is: {
            topicCategory: filters.topic
          }
        }
      });
    }

    if (filters.analysisStatus && filters.analysisStatus !== "all") {
      clauses.push({
        card: {
          is: {
            analysisStatus: filters.analysisStatus
          }
        }
      });
    }

    if (filters.reviewOnly) {
      clauses.push({
        card: {
          is: {
            recommendedToReview: true
          }
        }
      });
    }

    if (filters.searchQuery?.trim()) {
      const query = filters.searchQuery.trim();
      clauses.push({
        OR: [
          { title: { contains: query } },
          { authorName: { contains: query } },
          { card: { is: { summaryShort: { contains: query } } } },
          { card: { is: { summaryDetailed: { contains: query } } } },
          { card: { is: { topicCategory: { contains: query } } } },
          { card: { is: { keyPointsJson: { contains: query } } } },
          { card: { is: { keywordsJson: { contains: query } } } },
          { card: { is: { suggestedTagsJson: { contains: query } } } }
        ]
      });
    }

    return clauses.length > 0 ? { AND: clauses } : undefined;
  }

  private toVideoInsight(
    video:
      | (Prisma.VideoGetPayload<{
          include: {
            transcript: true;
            card: true;
          };
        }>)
      | null
  ): VideoInsight | null {
    if (!video || !video.card || !video.transcript) {
      return null;
    }

    const metadata = this.parseObject(video.rawMetadataJson);
    const platformExtra = this.sanitizePlatformExtra(this.parseObject(video.card.platformExtraJson));
    const deepAnalysis = this.parseDeepAnalysisResult(video.card.deepAnalysisJson);
    const favoriteDate = normalizeCalendarDate(video.favoriteDate) || video.favoriteDate;
    const resolvedTitle = this.resolveStoredVideoTitle({
      title: video.title,
      card: video.card,
      transcript: video.transcript
    });

    return {
      id: video.id,
      platform: (video.platform as PlatformId) ?? "douyin",
      sourcePlatform: (video.platform as PlatformId) ?? "douyin",
      contentType: "video",
      title: resolvedTitle,
      authorName: video.authorName ?? "未知作者",
      authorId: video.authorId ?? undefined,
      sourceUrl:
        (typeof metadata.sourceUrl === "string" ? metadata.sourceUrl : null) ??
        video.videoUrl ??
        "https://www.douyin.com/",
      coverUrl: video.coverUrl ?? undefined,
      favoriteDate,
      favoriteTime: video.favoriteTime,
      favoritedAt:
        (typeof metadata.favoritedAt === "string" ? metadata.favoritedAt : null) ??
        `${favoriteDate} ${video.favoriteTime}`,
      syncedAt:
        (typeof metadata.syncedAt === "string" ? metadata.syncedAt : null) ??
        this.formatDateTime(video.updatedAt),
      durationMinutes: Math.max(1, Math.round((video.durationSeconds ?? 60) / 60)),
      topicCategory: video.card.topicCategory,
      keywords: this.parseArray(video.card.keywordsJson),
      suggestedTags: this.parseArray(video.card.suggestedTagsJson),
      recommendedToReview: video.card.recommendedToReview,
      recommendedReason: video.card.recommendedReason,
      analysisStatus: video.card.analysisStatus as VideoInsight["analysisStatus"],
      transcriptSource: video.transcript.transcriptSource ?? undefined,
      summaryShort: video.card.summaryShort,
      summaryDetailed: video.card.summaryDetailed,
      keyPoints: this.parseArray(video.card.keyPointsJson),
      valueSummary: video.card.valueSummary,
      transcript: video.transcript.cleanedText || video.transcript.transcriptText,
      rawTranscript: video.transcript.transcriptText,
      videoType: deepAnalysis?.videoType ?? ((video.card.videoType as VideoType | null) ?? undefined),
      steps: deepAnalysis?.steps ?? [],
      keyScreenshots: deepAnalysis?.keyScreenshots ?? [],
      markdownExportPath: video.card.markdownExportPath ?? undefined,
      deepAnalysisAvailable: Boolean(video.card.deepAnalysisJson),
      videoUrl: video.videoUrl ?? "https://www.douyin.com/",
      userNote: video.card.userNote,
      analysisError: video.card.analysisError ?? undefined,
      platformExtra
    };
  }

  private toSyncRecord(task: {
    id: string;
    platform: string;
    platformAccountId?: string | null;
    syncMode?: string | null;
    syncScopeValue?: string | null;
    syncDate: string;
    totalCount: number;
    successCount: number;
    failedCount: number;
    status: string;
    dataSource?: string | null;
    errorMessage?: string | null;
    warningMessage?: string | null;
    updatedAt: Date;
  }): SyncRecord {
    return {
      id: task.id,
      platform: (task.platform as PlatformId) ?? "douyin",
      platformAccountId: task.platformAccountId ?? DEFAULT_PLATFORM_ACCOUNT_ID,
      syncMode: (task.syncMode as SyncRecord["syncMode"]) ?? "by_date",
      syncScopeValue: task.syncScopeValue ?? task.syncDate,
      syncDate: task.syncDate,
      totalCount: task.totalCount,
      successCount: task.successCount,
      failedCount: task.failedCount,
      status: task.status as SyncRecord["status"],
      lastRunAt: this.formatDateTime(task.updatedAt),
      dataSource: (task.dataSource as SyncRecord["dataSource"]) ?? undefined,
      errorMessage: task.errorMessage ?? undefined,
      warningMessage: task.warningMessage ?? undefined
    };
  }

  private async getStoredSuccessfulVideoMap(videoIds: string[]) {
    const normalizedIds = Array.from(new Set(videoIds.filter(Boolean)));

    if (normalizedIds.length === 0) {
      return new Map<string, VideoInsight>();
    }

    const storedVideos = await this.prisma.video.findMany({
      where: {
        id: {
          in: normalizedIds
        },
        card: {
          is: {
            analysisStatus: "success"
          }
        }
      },
      include: {
        transcript: true,
        card: true
      }
    });

    return storedVideos.reduce((acc, video) => {
      const insight = this.toVideoInsight(video);

      if (insight) {
        acc.set(insight.id, insight);
      }

      return acc;
    }, new Map<string, VideoInsight>());
  }

  private mergeSyncedVideoWithStoredInsight(
    storedVideo: VideoInsight,
    syncedVideo: VideoInsight
  ): VideoInsight {
    return {
      ...storedVideo,
      title: syncedVideo.title || storedVideo.title,
      authorName: syncedVideo.authorName || storedVideo.authorName,
      authorId: syncedVideo.authorId ?? storedVideo.authorId,
      sourceUrl: syncedVideo.sourceUrl || storedVideo.sourceUrl,
      videoUrl: syncedVideo.videoUrl || storedVideo.videoUrl,
      coverUrl: syncedVideo.coverUrl ?? storedVideo.coverUrl,
      favoriteDate: syncedVideo.favoriteDate,
      favoriteTime: syncedVideo.favoriteTime,
      favoritedAt: syncedVideo.favoritedAt,
      syncedAt: syncedVideo.syncedAt ?? storedVideo.syncedAt,
      durationMinutes: syncedVideo.durationMinutes || storedVideo.durationMinutes,
      platformExtra: {
        ...(storedVideo.platformExtra ?? {}),
        ...(syncedVideo.platformExtra ?? {})
      }
    };
  }

  private parseArray(value: string) {
    try {
      const parsed = JSON.parse(value) as string[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private parseJsonRecord(value: string | null | undefined) {
    if (!value) {
      return {} as Record<string, unknown>;
    }

    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private parseObject(value: string | null | undefined) {
    if (!value) {
      return {};
    }

    try {
      const parsed = JSON.parse(value) as Record<string, string | number | boolean | null>;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  private sanitizePlatformExtra(
    platformExtra: Record<string, string | number | boolean | null> | null | undefined
  ) {
    const sanitized = {
      ...(platformExtra ?? {})
    };
    const folderName = getFolderNameFromPlatformExtra(sanitized);

    if (folderName) {
      sanitized.folderName = folderName;
      sanitized.folder_name = folderName;
      sanitized["\u6536\u85cf\u5939"] = folderName;
    } else {
      delete sanitized.folderName;
      delete sanitized.folder_name;
      delete sanitized["\u6536\u85cf\u5939"];
      delete sanitized.folderSource;
    }

    return sanitized;
  }

  private async getLatestSyncTime(platform: PlatformId) {
    const task = await this.prisma.syncTask.findFirst({
      where: { platform },
      orderBy: [{ updatedAt: "desc" }]
    });

    return task ? this.formatDateTime(task.updatedAt) : null;
  }

  private buildComingSoonPlatform(platform: PlatformId): PlatformConnection {
    return {
      id: `${platform}-main`,
      platform,
      label: platform === "bilibili" ? "B站" : "小红书",
      status: "coming-soon",
      accountName: null,
      description: "即将支持，当前版本仅预留结构与入口。",
      lastAuthorizedAt: null,
      lastSyncAt: null,
      isComingSoon: true,
      canConnect: false,
      canSync: false,
      canDisconnect: false
    };
  }

  private async getSettingMap() {
    const settings = await this.prisma.appSetting.findMany();
    return new Map(settings.map((item) => [item.key, item.value ?? ""]));
  }

  private async setAppSetting(key: string, value: string) {
    await this.prisma.appSetting.upsert({
      where: { key },
      update: {
        value
      },
      create: {
        key,
        value,
        updatedAt: this.nowDate()
      }
    });
  }

  private async appendSyncLog(
    syncTaskId: string,
    level: SyncLogEntry["level"],
    phase: string,
    message: string
  ) {
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO sync_logs (id, sync_task_id, level, phase, message, created_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      syncTaskId,
      level,
      phase,
      message
    );
  }

  private resolveDouyinAuthFilePathFromSettings(settings: Map<string, string>) {
    return (
      settings.get(PLATFORM_SESSION_KEYS.douyinOauthAuthFilePath) ||
      settings.get(SETTINGS_KEYS.douyinOauthAuthFilePath) ||
      this.defaultDouyinAuthFilePath
    );
  }

  private resolveDouyinOAuthConfig(settings: Map<string, string>): DouyinOAuthConfig {
    return {
      clientKey:
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.douyinOauthClientKey)) ||
        this.normalizeNullableValue(process.env.DOUYIN_OAUTH_CLIENT_KEY) ||
        "",
      clientSecret:
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.douyinOauthClientSecret)) ||
        this.normalizeNullableValue(process.env.DOUYIN_OAUTH_CLIENT_SECRET) ||
        "",
      redirectUri:
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.douyinOauthRedirectUri)) ||
        this.normalizeNullableValue(process.env.DOUYIN_OAUTH_REDIRECT_URI) ||
        "",
      scope:
        this.normalizeNullableValue(settings.get(SETTINGS_KEYS.douyinOauthScope)) ||
        this.normalizeNullableValue(process.env.DOUYIN_OAUTH_SCOPE) ||
        "user_info",
      authFilePath: this.resolveDouyinAuthFilePathFromSettings(settings)
    };
  }

  private async resolveDouyinAuthorizationState(config: DouyinOAuthConfig): Promise<{
    status: PlatformConnection["status"];
    authorization: DouyinOAuthAuthorization | null;
  }> {
    const authorization = await this.oauthService.readAuthorization(config.authFilePath);

    if (!authorization) {
      return {
        status: "disconnected",
        authorization: null
      };
    }

    const expiresAt = Date.parse(authorization.accessTokenExpiresAt);
    if (Number.isFinite(expiresAt) && expiresAt > Date.now() + 5 * 60 * 1000) {
      return {
        status: "connected",
        authorization
      };
    }

    try {
      const refreshed = await this.oauthService.getValidAuthorization(config);
      return refreshed
        ? {
            status: "connected",
            authorization: refreshed
          }
        : {
            status: "disconnected",
            authorization: null
          };
    } catch {
      return {
        status: "expired",
        authorization
      };
    }
  }

  private resolveStorageStatePathFromSettings(settings: Map<string, string>) {
    return (
      settings.get(SETTINGS_KEYS.storageStatePath) ||
      settings.get(PLATFORM_SESSION_KEYS.douyinStorageStatePath) ||
      this.defaultStorageStatePath
    );
  }

  private async getResolvedStorageStatePath() {
    return this.resolveStorageStatePathFromSettings(await this.getSettingMap());
  }

  private normalizeNullableValue(value: string | undefined) {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }

  private resolveFavoriteItemTitle(item: DouyinFavoriteItem) {
    const preferredTitle =
      this.normalizeTitleCandidate(item.title) || this.normalizeTitleCandidate(item.excerpt);

    return preferredTitle || `抖音收藏视频 ${item.platformVideoId.slice(-6)}`;
  }

  private resolveStoredVideoTitle(video: {
    title: string | null;
    card: { summaryShort: string; summaryDetailed: string };
    transcript: { cleanedText: string; transcriptText: string };
  }) {
    const rawTitle = normalizeInlineText(video.title);

    if (rawTitle && !isGeneratedDouyinTitle(rawTitle)) {
      return rawTitle;
    }

    const candidates = [
      this.extractVisibleTextFromSummary(video.card.summaryDetailed),
      video.transcript.cleanedText,
      video.transcript.transcriptText,
      video.card.summaryShort
    ];

    for (const candidate of candidates) {
      const normalizedCandidate = this.normalizeTitleCandidate(candidate);

      if (normalizedCandidate) {
        return normalizedCandidate;
      }
    }

    return rawTitle || "未命名视频";
  }

  private extractVisibleTextFromSummary(summaryDetailed: string | null | undefined) {
    const normalized = normalizeInlineText(summaryDetailed);

    if (!normalized) {
      return "";
    }

    const marker = "页面可见文本：";
    const markerIndex = normalized.lastIndexOf(marker);

    return markerIndex >= 0 ? normalized.slice(markerIndex + marker.length).trim() : normalized;
  }

  private normalizeTitleCandidate(value: string | null | undefined) {
    const normalized = normalizeInlineText(value);

    if (!normalized) {
      return "";
    }

    const segments = dedupeRepeatedText(normalized)
      .split(/[。！？\r\n]+/)
      .map((segment) => normalizeInlineText(segment))
      .filter(
        (segment) =>
          segment.length >= 4 &&
          !/^(当前已同步标题|抓取来源|已提取|当前使用|后台分析失败|已完成收藏同步)/.test(segment)
      );

    const candidate = trimLeadingEngagementMetric(segments[0] ?? normalized);

    return candidate && !isGeneratedDouyinTitle(candidate) ? candidate : "";
  }

  private isLoginBlockingError(error: unknown) {
    const message = toErrorMessage(error);
    return (
      message.includes("登录态已失效") ||
      message.includes("扫码登录") ||
      message.includes("Playwright 浏览器")
    );
  }

  private parseDateTime(label: string) {
    const [datePart, timePart] = label.split(" ");

    if (!datePart || !timePart) {
      return this.nowDate();
    }

    return new Date(`${datePart}T${timePart}:00`);
  }

  private formatDateTime(value: Date) {
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    })
      .format(value)
      .replace(/\//g, "-");
  }

  private nowDate() {
    return new Date();
  }
}
