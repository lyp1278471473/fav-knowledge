import type {
  AppSession,
  ContentInsight,
  PlatformConnection,
  SettingsGroup,
  SyncRecord
} from "./contracts";

const DEMO_SESSION: AppSession = {
  isLoggedIn: false,
  userId: "local-user",
  username: "local-user",
  displayName: "本地用户",
  avatarUrl: null,
  lastLoginAt: null,
  accountName: "本地用户"
};

const DEMO_PLATFORMS: PlatformConnection[] = [
  {
    id: "douyin-main",
    platform: "douyin",
    label: "抖音",
    status: "connected",
    accountName: "douyin_user_demo",
    description: "已连接，可以同步收藏内容。",
    lastAuthorizedAt: "2026-04-18 09:40",
    lastSyncAt: "2026-04-18 10:30",
    isComingSoon: false,
    canConnect: false,
    canSync: true,
    canDisconnect: true,
    authMode: "browser-session",
    authFilePath: "./data/auth/douyin-oauth.json",
    platformUserId: "open_id_demo",
    storageStatePath: "./data/auth/storage-state.json"
  },
  {
    id: "bilibili-main",
    platform: "bilibili",
    label: "B站",
    status: "coming-soon",
    accountName: null,
    description: "即将支持，当前版本仅预留入口。",
    lastAuthorizedAt: null,
    lastSyncAt: null,
    isComingSoon: true,
    canConnect: false,
    canSync: false,
    canDisconnect: false
  },
  {
    id: "xiaohongshu-main",
    platform: "xiaohongshu",
    label: "小红书",
    status: "coming-soon",
    accountName: null,
    description: "即将支持，当前版本仅预留入口。",
    lastAuthorizedAt: null,
    lastSyncAt: null,
    isComingSoon: true,
    canConnect: false,
    canSync: false,
    canDisconnect: false
  }
];

export const demoContent: ContentInsight[] = [
  {
    id: "video-ai-agent",
    platform: "douyin",
    sourcePlatform: "douyin",
    contentType: "video",
    title: "用 AI Agent 重组收藏内容，让碎片笔记变成可执行清单",
    authorName: "时序研究所",
    sourceUrl: "https://www.douyin.com/",
    videoUrl: "https://www.douyin.com/",
    favoriteDate: "2026-04-16",
    favoriteTime: "08:24",
    favoritedAt: "2026-04-16 08:24",
    syncedAt: "2026-04-18 10:30",
    durationMinutes: 6,
    topicCategory: "AI",
    keywords: ["Agent", "学习系统", "执行闭环"],
    suggestedTags: ["AI 工作流", "知识沉淀", "效率"],
    recommendedToReview: true,
    recommendedReason: "内容结构完整，适合转成长期复用的方法论。",
    analysisStatus: "success",
    summaryShort: "视频主张把收藏内容接入统一理解链路，再转换成可执行的行动项。",
    summaryDetailed:
      "作者把收藏流程拆成采集、理解、执行三层，强调重点不是单次总结，而是让收藏内容持续被调用。",
    keyPoints: [
      "收藏链路需要统一的结构化字段。",
      "高价值内容应该转成任务或复盘动作。",
      "单次总结不如可持续调用的知识流程。"
    ],
    valueSummary: "适合作为知识整理产品的默认工作流参考。",
    transcript:
      "我们真正需要的不是一个会总结的工具，而是一个会把收藏内容继续往前推的系统。",
    videoType: "opinion",
    steps: [],
    keyScreenshots: [],
    deepAnalysisAvailable: false,
    userNote: "",
    platformExtra: {
      收藏来源: "抖音收藏",
      抓取方式: "Playwright"
    }
  },
  {
    id: "video-screen-demo",
    platform: "douyin",
    sourcePlatform: "douyin",
    contentType: "video",
    title: "网站录屏讲解：如何用搜索面板快速定位高价值收藏",
    authorName: "产品冷启动笔记",
    sourceUrl: "https://www.douyin.com/",
    videoUrl: "https://www.douyin.com/",
    favoriteDate: "2026-04-16",
    favoriteTime: "10:11",
    favoritedAt: "2026-04-16 10:11",
    syncedAt: "2026-04-18 10:30",
    durationMinutes: 4,
    topicCategory: "产品",
    keywords: ["搜索", "录屏", "知识库"],
    suggestedTags: ["产品思考", "界面流程", "体验设计"],
    recommendedToReview: true,
    recommendedReason: "对详情页的录屏理解和步骤展示很有参考价值。",
    analysisStatus: "success",
    summaryShort: "录屏展示了搜索、筛选和结果反馈这三个核心交互。",
    summaryDetailed:
      "作者以录屏方式拆解搜索入口、筛选条件和结果状态，强调信息型产品应优先降低定位成本。",
    keyPoints: [
      "搜索入口要固定可见。",
      "筛选项要少而清晰。",
      "结果变化需要及时反馈。"
    ],
    valueSummary: "适合作为流程型视频的详情展示样例。",
    transcript: "如果用户点开应用就是想找一个观点，他需要的是检索，而不是推荐。",
    videoType: "screencast",
    steps: [
      {
        title: "打开搜索面板",
        description: "从顶部搜索框进入内容检索入口。",
        timestampMs: 4000
      },
      {
        title: "按主题筛选",
        description: "通过主题过滤快速缩小候选结果。",
        timestampMs: 12000
      }
    ],
    keyScreenshots: [],
    deepAnalysisAvailable: false,
    userNote: "",
    platformExtra: {
      收藏来源: "抖音收藏",
      抓取方式: "Playwright"
    }
  }
];

export const demoSyncRecords: SyncRecord[] = [
  {
    id: "sync-0418",
    platform: "douyin",
    platformAccountId: "douyin-main",
    syncMode: "by_date",
    syncScopeValue: "2026-04-18",
    syncDate: "2026-04-18",
    totalCount: 42,
    successCount: 38,
    failedCount: 2,
    status: "completed",
    lastRunAt: "2026-04-18 10:30",
    dataSource: "mock"
  },
  {
    id: "sync-0417",
    platform: "douyin",
    platformAccountId: "douyin-main",
    syncMode: "by_date",
    syncScopeValue: "2026-04-17",
    syncDate: "2026-04-17",
    totalCount: 35,
    successCount: 34,
    failedCount: 1,
    status: "completed",
    lastRunAt: "2026-04-17 18:12",
    dataSource: "mock"
  }
];

export const demoSettings: SettingsGroup[] = [
  {
    id: "ai",
    title: "AI 服务设置",
    description: "配置结构化总结能力，供普通内容摘要和视频最终笔记使用。",
    items: [
      {
        key: "analysis_provider",
        label: "总结 Provider",
        value: "",
        helper: "当前实现支持 openai_compatible，后续可继续扩展。"
      },
      {
        key: "analysis_model",
        label: "总结模型",
        value: "",
        helper: "用于生成 summary_short、key_points、topic_category 和视频最终笔记。"
      },
      {
        key: "analysis_api_base",
        label: "总结 API Base",
        value: "",
        helper: "可替换为兼容 OpenAI 的企业网关，例如火山引擎兼容网关。"
      },
      {
        key: "analysis_api_key",
        label: "总结 API Key",
        value: "",
        helper: "供结构化总结调用使用。"
      }
    ]
  },
  {
    id: "asr",
    title: "转写服务设置",
    description: "优先取字幕，无字幕时回退到在线 ASR / Whisper。",
    items: [
      {
        key: "transcript_strategy",
        label: "转写策略",
        value: "subtitle-first",
        helper: "默认优先使用字幕，再回退到音频转写。"
      },
      {
        key: "transcript_provider",
        label: "转写 Provider",
        value: "",
        helper: "当前实现支持 openai_compatible，可对接火山等兼容网关。"
      },
      {
        key: "transcript_model",
        label: "转写模型",
        value: "",
        helper: "填写兼容 /audio/transcriptions 的模型名。"
      },
      {
        key: "transcript_api_base",
        label: "转写 API Base",
        value: "",
        helper: "独立于视觉和总结能力配置。"
      },
      {
        key: "transcript_api_key",
        label: "转写 API Key",
        value: "",
        helper: "供音频转写调用使用。"
      }
    ]
  },
  {
    id: "video-analysis",
    title: "视频理解设置",
    description: "控制手动重分析时的关键帧、视觉理解与 Markdown 导出行为。",
    items: [
      {
        key: "video_analysis_default_preset",
        label: "默认分析档位",
        value: "fast",
        helper: "可选 fast 或 quality；详情页也可以在单次重分析时临时覆盖。"
      },
      {
        key: "video_analysis_default_include_screenshots",
        label: "默认生成关键截图",
        value: "true",
        helper: "第一版建议保持开启，方便在详情页和 Markdown 里复用。"
      },
      {
        key: "video_analysis_default_export_markdown",
        label: "默认导出 Markdown",
        value: "false",
        helper: "默认关闭，只有在本次分析显式勾选时才自动导出。"
      },
      {
        key: "vision_provider",
        label: "视觉 Provider",
        value: "",
        helper: "当前实现支持 openai_compatible，用于关键帧 OCR 和画面理解。"
      },
      {
        key: "vision_api_base",
        label: "视觉 API Base",
        value: "",
        helper: "可单独指向视觉模型网关，不和转写、总结绑死。"
      },
      {
        key: "vision_api_key",
        label: "视觉 API Key",
        value: "",
        helper: "供关键帧 OCR 与画面理解使用。"
      },
      {
        key: "vision_fast_model",
        label: "快速档视觉模型",
        value: "",
        helper: "快速档优先控制成本与速度。"
      },
      {
        key: "vision_quality_model",
        label: "高质量档视觉模型",
        value: "",
        helper: "高质量档会配合更多关键帧提升画面理解完整度。"
      },
      {
        key: "video_analysis_fast_frame_count",
        label: "快速档关键帧数",
        value: "6",
        helper: "默认 6 张关键帧。"
      },
      {
        key: "video_analysis_quality_frame_count",
        label: "高质量档关键帧数",
        value: "12",
        helper: "默认 12 张关键帧。"
      },
      {
        key: "ffmpeg_path",
        label: "FFmpeg 路径",
        value: "ffmpeg",
        helper: "可填写绝对路径，未安装 FFmpeg 时手动重分析会直接报错提示。"
      },
      {
        key: "obsidian_export_dir",
        label: "Obsidian 导出目录",
        value: "",
        helper: "Markdown 导出会在该目录下创建笔记和 attachments 文件夹。"
      }
    ]
  },
  {
    id: "douyin",
    title: "Douyin OAuth",
    description: "Configure the official mainland Douyin Open Platform OAuth flow.",
    items: [
      {
        key: "douyin_oauth_client_key",
        label: "Client Key",
        value: "",
        helper: "Use the Client Key from developer.open-douyin.com."
      },
      {
        key: "douyin_oauth_client_secret",
        label: "Client Secret",
        value: "",
        helper: "Used for exchanging the authorization code for access_token."
      },
      {
        key: "douyin_oauth_redirect_uri",
        label: "Redirect URI",
        value: "",
        helper: "Must exactly match the HTTPS callback URL configured in the Douyin console."
      },
      {
        key: "douyin_oauth_scope",
        label: "OAuth Scope",
        value: "user_info",
        helper: "Default scope is user_info, which is enough for basic account info."
      },
      {
        key: "douyin_oauth_auth_file_path",
        label: "Auth File Path",
        value: "./data/auth/douyin-oauth.json",
        helper: "The app saves access_token, refresh_token and open_id into this JSON file."
      }
    ]
  },
  {
    id: "storage",
    title: "本地存储设置",
    description: "管理 SQLite 路径、浏览器登录态缓存与本地文件输出目录。",
    items: [
      {
        key: "local_db_path",
        label: "数据库路径",
        value: "./data/cangzhi.sqlite",
        helper: "建议保存在用户目录下，便于备份和迁移。"
      },
      {
        key: "storage_state_path",
        label: "登录态缓存",
        value: "./data/auth/storage-state.json",
        helper: "用于复用抖音浏览器登录态和媒体下载 Cookie。"
      }
    ]
  }
];

export function cloneDemoContent() {
  return structuredClone(demoContent);
}

export function cloneDemoVideos() {
  return cloneDemoContent();
}

export function cloneDemoSyncRecords() {
  return structuredClone(demoSyncRecords);
}

export function cloneDemoSettings() {
  return structuredClone(demoSettings);
}

export function cloneDemoSession() {
  return structuredClone(DEMO_SESSION);
}

export function cloneDemoLoginStatus() {
  return cloneDemoSession();
}

export function cloneDemoPlatforms() {
  return structuredClone(DEMO_PLATFORMS);
}

export function createGeneratedContent(syncDate: string): ContentInsight[] {
  const slots = ["09:10", "10:45"];

  return demoContent.map((item, index) => ({
    ...structuredClone(item),
    id: `${item.id}-${syncDate}-${index + 1}`,
    favoriteDate: syncDate,
    favoriteTime: slots[index] ?? "12:00",
    favoritedAt: `${syncDate} ${slots[index] ?? "12:00"}`,
    syncedAt: `${syncDate} 22:00`,
    analysisStatus: index === 0 ? "success" : "queued",
    userNote: ""
  }));
}

export function createGeneratedVideos(syncDate: string) {
  return createGeneratedContent(syncDate);
}

export const demoVideos = demoContent;
export const demoLoginStatus = DEMO_SESSION;
