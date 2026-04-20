import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ExternalLink, LoaderCircle, Search, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import { getStatusMeta } from "@/lib/utils";
import type {
  ContentInsight,
  ReanalyzeContentOptions,
  SettingsGroup,
  VideoType
} from "@/lib/types";
import { useAppStore } from "@/stores/use-app-store";

const ALL_TOPICS_LABEL = "全部主题";
const ALL_FOLDERS_LABEL = "全部收藏夹";
const UNCATEGORIZED_FOLDER_LABEL = "未归类";

const platformTabs: Array<{
  value: "all" | "douyin" | "bilibili" | "xiaohongshu";
  label: string;
  disabled?: boolean;
}> = [
  { value: "all", label: "全部" },
  { value: "douyin", label: "抖音" },
  { value: "bilibili", label: "B站", disabled: true },
  { value: "xiaohongshu", label: "小红书", disabled: true }
];

const VIDEO_TYPE_LABELS: Record<VideoType, string> = {
  opinion: "观点型",
  demo: "演示型",
  screencast: "录屏型",
  unboxing: "开箱型",
  montage: "混剪型"
};

function getFolderName(item: ContentInsight) {
  const directCandidates = [
    item.platformExtra?.folderName,
    item.platformExtra?.folder_name,
    item.platformExtra?.collects_name,
    item.platformExtra?.["收藏夹"],
    item.platformExtra?.["文件夹"],
    item.platformExtra?.["收藏夹名称"]
  ];

  for (const candidate of directCandidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return UNCATEGORIZED_FOLDER_LABEL;
}

function sortChineseLabels(values: string[]) {
  return [...values].sort((left, right) => left.localeCompare(right, "zh-CN"));
}

function getPlatformLabel(platform: ContentInsight["platform"]) {
  if (platform === "douyin") {
    return "抖音";
  }

  if (platform === "bilibili") {
    return "B站";
  }

  return "小红书";
}

function getVideoTypeLabel(videoType: ContentInsight["videoType"]) {
  return videoType ? VIDEO_TYPE_LABELS[videoType] : "待识别";
}

function getSettingValue(settingsGroups: SettingsGroup[], key: string, fallbackValue: string) {
  for (const group of settingsGroups) {
    const item = group.items.find((candidate) => candidate.key === key);

    if (item) {
      return item.value;
    }
  }

  return fallbackValue;
}

function toFileUrl(filePath: string) {
  const normalized = filePath.replace(/\\/g, "/");
  return normalized.startsWith("/") ? `file://${normalized}` : `file:///${normalized}`;
}

function getPreviewImageSrc(item: Pick<ContentInsight, "coverUrl" | "keyScreenshots">) {
  const screenshotPath = item.keyScreenshots?.[0]?.imagePath;

  if (screenshotPath) {
    return toFileUrl(screenshotPath);
  }

  return item.coverUrl ?? null;
}

function formatTimestamp(timestampMs: number) {
  const totalSeconds = Math.max(0, Math.floor(timestampMs / 1000));
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function KnowledgePage() {
  const {
    platformView,
    setPlatformView,
    searchQuery,
    setSearchQuery,
    topicFilter,
    setTopicFilter,
    analysisFilter,
    setAnalysisFilter,
    reviewOnly,
    setReviewOnly,
    content,
    platformFolders,
    settingsGroups,
    selectedContentId,
    selectContent,
    updateNote,
    reanalyzeContent,
    exportContentMarkdown,
    analyzingContentIds,
    exportingContentIds,
    errorMessage,
    resetFilters
  } = useAppStore();
  const [noteDraft, setNoteDraft] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);
  const [folderFilter, setFolderFilter] = useState(ALL_FOLDERS_LABEL);
  const [showReanalyzePanel, setShowReanalyzePanel] = useState(false);
  const [reanalyzeOptions, setReanalyzeOptions] = useState<ReanalyzeContentOptions>({
    preset: "default",
    includeScreenshots: true,
    exportMarkdown: false
  });

  const defaultReanalyzeOptions = useMemo<ReanalyzeContentOptions>(
    () => ({
      preset: "default",
      includeScreenshots:
        getSettingValue(
          settingsGroups,
          "video_analysis_default_include_screenshots",
          "true"
        ) !== "false",
      exportMarkdown:
        getSettingValue(settingsGroups, "video_analysis_default_export_markdown", "false") ===
        "true"
    }),
    [settingsGroups]
  );

  const platformScopedContent = useMemo(
    () => content.filter((item) => platformView === "all" || item.platform === platformView),
    [content, platformView]
  );

  const topics = useMemo(
    () => [
      ALL_TOPICS_LABEL,
      ...sortChineseLabels([...new Set(platformScopedContent.map((item) => item.topicCategory))])
    ],
    [platformScopedContent]
  );

  const knownFolders = useMemo(() => {
    const folderCandidates = [
      ...platformFolders
        .filter((folder) => platformView === "all" || folder.platform === platformView)
        .map((folder) => folder.name),
      ...platformScopedContent.map((item) => getFolderName(item))
    ];

    return sortChineseLabels(
      [...new Set(folderCandidates)].filter(
        (folderName) => folderName && folderName !== UNCATEGORIZED_FOLDER_LABEL
      )
    );
  }, [platformFolders, platformScopedContent, platformView]);

  const folders = useMemo(() => {
    if (knownFolders.length === 0) {
      return [ALL_FOLDERS_LABEL];
    }

    const hasUncategorized = platformScopedContent.some(
      (item) => getFolderName(item) === UNCATEGORIZED_FOLDER_LABEL
    );

    return [
      ALL_FOLDERS_LABEL,
      ...knownFolders,
      ...(hasUncategorized ? [UNCATEGORIZED_FOLDER_LABEL] : [])
    ];
  }, [knownFolders, platformScopedContent]);

  const filteredContent = useMemo(() => {
    return platformScopedContent.filter((item) => {
      const itemFolderName = getFolderName(item);
      const matchesFolder =
        folderFilter === ALL_FOLDERS_LABEL || itemFolderName === folderFilter;
      const matchesTopic = topicFilter === ALL_TOPICS_LABEL || item.topicCategory === topicFilter;
      const matchesStatus = analysisFilter === "all" || item.analysisStatus === analysisFilter;
      const matchesReview = !reviewOnly || item.recommendedToReview;
      const keywordSource = [
        item.title,
        item.authorName,
        item.summaryShort,
        item.summaryDetailed,
        item.topicCategory,
        item.keywords.join(" "),
        item.suggestedTags.join(" "),
        getFolderName(item)
      ]
        .join(" ")
        .toLowerCase();
      const matchesSearch = keywordSource.includes(searchQuery.trim().toLowerCase());

      return (
        matchesFolder &&
        matchesTopic &&
        matchesStatus &&
        matchesReview &&
        matchesSearch
      );
    });
  }, [analysisFilter, folderFilter, platformScopedContent, reviewOnly, searchQuery, topicFilter]);

  const groupedContent = useMemo(() => {
    const groups = new Map<string, ContentInsight[]>();

    for (const item of filteredContent) {
      const folderName = getFolderName(item);
      const existingItems = groups.get(folderName) ?? [];
      existingItems.push(item);
      groups.set(folderName, existingItems);
    }

    return Array.from(groups.entries())
      .map(([folderName, items]) => ({
        folderName,
        items: [...items].sort((left, right) => left.title.localeCompare(right.title, "zh-CN"))
      }))
      .sort((left, right) => left.folderName.localeCompare(right.folderName, "zh-CN"));
  }, [filteredContent]);

  const selectedContent =
    filteredContent.find((item) => item.id === selectedContentId) ?? filteredContent[0] ?? null;
  const selectedPreviewImageSrc = selectedContent ? getPreviewImageSrc(selectedContent) : null;
  const selectedPreviewFrame = selectedContent?.keyScreenshots?.[0] ?? null;
  const isAnalyzingSelected =
    selectedContent !== null && analyzingContentIds.includes(selectedContent.id);
  const isExportingSelected =
    selectedContent !== null && exportingContentIds.includes(selectedContent.id);

  useEffect(() => {
    if (selectedContent && selectedContent.id !== selectedContentId) {
      selectContent(selectedContent.id);
    }

    if (!selectedContent && filteredContent.length === 0) {
      selectContent("");
    }
  }, [filteredContent, selectContent, selectedContent, selectedContentId]);

  useEffect(() => {
    setNoteDraft(selectedContent?.userNote ?? "");
    setShowTranscript(false);
    setReanalyzeOptions(defaultReanalyzeOptions);
  }, [defaultReanalyzeOptions, selectedContent?.id, selectedContent?.userNote]);

  useEffect(() => {
    if (!folders.includes(folderFilter)) {
      setFolderFilter(ALL_FOLDERS_LABEL);
    }
  }, [folderFilter, folders]);

  return (
    <div className="relative flex h-screen flex-col bg-[var(--bg)]">
      <div className="border-b border-[var(--line)] bg-white px-6 py-4">
        <div className="mb-4">
          <h1 className="text-3xl font-semibold text-[var(--foreground)]">知识库</h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            按收藏夹浏览已保存内容，并在详情页手动触发深度视频分析。
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {platformTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              disabled={tab.disabled}
              onClick={() => setPlatformView(tab.value)}
              className={`inline-flex items-center rounded-xl border px-4 py-2 text-sm transition ${
                platformView === tab.value
                  ? "border-[var(--primary-soft)] bg-[var(--primary-soft)] text-[var(--primary)]"
                  : "border-[var(--line)] bg-white text-[var(--foreground)]"
              } ${tab.disabled ? "cursor-not-allowed opacity-55" : ""}`}
            >
              {tab.label}
              {tab.disabled ? (
                <span className="ml-2 rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                  即将支持
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-[420px] flex-col border-r border-[var(--line)] bg-white">
          <div className="border-b border-[var(--line)] p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <Input
                type="text"
                placeholder="搜索收藏夹、标题、作者、关键词..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="pl-9"
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <select
                value={platformView}
                onChange={(event) =>
                  setPlatformView(event.target.value as typeof platformView)
                }
                className="h-10 rounded-xl border border-[var(--line)] bg-[var(--input-background)] px-3 text-sm text-[var(--foreground)] outline-none"
              >
                <option value="all">全部平台</option>
                <option value="douyin">抖音</option>
                <option value="bilibili" disabled>
                  B站（即将支持）
                </option>
                <option value="xiaohongshu" disabled>
                  小红书（即将支持）
                </option>
              </select>

              <select
                value={topicFilter}
                onChange={(event) => setTopicFilter(event.target.value)}
                className="h-10 rounded-xl border border-[var(--line)] bg-[var(--input-background)] px-3 text-sm text-[var(--foreground)] outline-none"
              >
                {topics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <select
                value={folderFilter}
                onChange={(event) => setFolderFilter(event.target.value)}
                className="h-10 rounded-xl border border-[var(--line)] bg-[var(--input-background)] px-3 text-sm text-[var(--foreground)] outline-none"
              >
                {folders.map((folder) => (
                  <option key={folder} value={folder}>
                    {folder}
                  </option>
                ))}
              </select>

              <select
                value={analysisFilter}
                onChange={(event) => setAnalysisFilter(event.target.value as typeof analysisFilter)}
                className="h-10 rounded-xl border border-[var(--line)] bg-[var(--input-background)] px-3 text-sm text-[var(--foreground)] outline-none"
              >
                <option value="all">全部状态</option>
                <option value="success">已分析</option>
                <option value="queued">排队中</option>
                <option value="processing">分析中</option>
                <option value="failed">失败</option>
              </select>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2">
              <Button
                variant="secondary"
                className={`justify-center rounded-xl border border-[var(--line)] ${
                  reviewOnly ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "bg-white"
                }`}
                onClick={() => setReviewOnly(!reviewOnly)}
              >
                {reviewOnly ? "仅看值得复习" : "显示全部"}
              </Button>
            </div>

            <Button
              variant="ghost"
              className="mt-3 h-10 w-full justify-center rounded-xl border border-[var(--line)] bg-white"
              onClick={() => {
                resetFilters();
                setFolderFilter(ALL_FOLDERS_LABEL);
              }}
            >
              清空筛选
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {groupedContent.map((group) => (
              <div key={group.folderName} className="border-b border-[var(--line)]">
                <div className="sticky top-0 z-10 flex items-center justify-between bg-[var(--secondary)]/85 px-4 py-2 text-xs text-[var(--muted-foreground)] backdrop-blur">
                  <span>{group.folderName}</span>
                  <span>{group.items.length} 条</span>
                </div>

                {group.items.map((item) => {
                  const status = getStatusMeta(item.analysisStatus);
                  const isActive = item.id === selectedContent?.id;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectContent(item.id)}
                      className={`w-full border-t border-[var(--line)] p-4 text-left transition ${
                        isActive
                          ? "border-l-4 border-l-[var(--primary)] bg-[var(--accent)]"
                          : "border-l-4 border-l-transparent hover:bg-[var(--accent)]/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="flex-1 text-sm font-medium leading-6 text-[var(--foreground)]">
                          {item.title}
                        </h3>
                        {item.recommendedToReview ? (
                          <Star className="mt-0.5 h-4 w-4 fill-amber-500 text-amber-500" />
                        ) : null}
                      </div>

                      <div className="mt-2 text-xs text-[var(--muted-foreground)]">
                        {item.authorName}
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Badge variant="neutral">{getPlatformLabel(item.platform)}</Badge>
                        <Badge variant="neutral">{group.folderName}</Badge>
                        <Badge variant="neutral">{item.topicCategory}</Badge>
                        {item.videoType ? (
                          <Badge variant="info">{getVideoTypeLabel(item.videoType)}</Badge>
                        ) : null}
                      </div>

                      <div className="mt-3 flex items-center justify-between text-xs">
                        <span className="text-[var(--muted-foreground)]">
                          {item.syncedAt ? `同步于 ${item.syncedAt}` : "暂无同步时间"}
                        </span>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}

            {filteredContent.length === 0 ? (
              <div className="p-6 text-sm text-[var(--muted-foreground)]">
                当前筛选条件下没有内容。
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-4xl space-y-6 p-8">
            {errorMessage ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {errorMessage}
              </div>
            ) : null}

            {selectedContent ? (
              <>
                {selectedContent.analysisError ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                    {selectedContent.analysisError}
                  </div>
                ) : null}

                <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="flex-1 text-2xl font-semibold text-[var(--foreground)]">
                      {selectedContent.title}
                    </h2>
                    {selectedContent.recommendedToReview ? (
                      <Badge variant="warning">值得复习</Badge>
                    ) : null}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-[var(--muted-foreground)]">
                    <span>{selectedContent.authorName}</span>
                    <span>|</span>
                    <Badge variant="neutral">{getPlatformLabel(selectedContent.platform)}</Badge>
                    <Badge variant="neutral">{getFolderName(selectedContent)}</Badge>
                    <Badge variant="info">{getVideoTypeLabel(selectedContent.videoType)}</Badge>
                    {selectedContent.syncedAt ? <span>| 同步于 {selectedContent.syncedAt}</span> : null}
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-[var(--primary)]"
                      onClick={() => {
                        if (window.cangzhi?.openExternal) {
                          void window.cangzhi.openExternal(selectedContent.sourceUrl);
                        } else {
                          window.open(selectedContent.sourceUrl, "_blank", "noopener,noreferrer");
                        }
                      }}
                    >
                      <ExternalLink className="h-3 w-3" />
                      打开原视频
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Badge variant="info">{selectedContent.topicCategory}</Badge>
                    {selectedContent.keywords.map((keyword) => (
                      <Badge key={keyword} variant="neutral">
                        {keyword}
                      </Badge>
                    ))}
                  </div>
                </Surface>

                <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm text-[var(--muted-foreground)]">摘要与结构化结果</h3>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        深度视频理解只在详情页手动重分析时触发。
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        className="rounded-xl border border-[var(--line)] bg-white"
                        disabled={isAnalyzingSelected}
                        onClick={() => setShowReanalyzePanel(true)}
                      >
                        {isAnalyzingSelected ? (
                          <>
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                            分析中...
                          </>
                        ) : (
                          "重新分析"
                        )}
                      </Button>
                      <Button
                        variant="secondary"
                        className="rounded-xl border border-[var(--line)] bg-white"
                        disabled={!selectedContent.deepAnalysisAvailable || isExportingSelected}
                        onClick={() => void exportContentMarkdown(selectedContent.id)}
                      >
                        {isExportingSelected ? (
                          <>
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                            导出中...
                          </>
                        ) : selectedContent.markdownExportPath ? (
                          "重新导出 Markdown"
                        ) : (
                          "导出 Markdown"
                        )}
                      </Button>
                    </div>
                  </div>

                  {selectedContent.markdownExportPath ? (
                    <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--secondary)] px-4 py-3 text-xs text-[var(--muted-foreground)]">
                      最近导出路径：{selectedContent.markdownExportPath}
                    </div>
                  ) : null}

                  {selectedPreviewImageSrc ? (
                    <div className="mt-6 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--secondary)]">
                      <div className="aspect-[16/9] overflow-hidden bg-[var(--accent)]">
                        <img
                          src={selectedPreviewImageSrc}
                          alt={selectedContent.title}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-[var(--muted-foreground)]">
                        <span>{selectedPreviewFrame ? "摘要预览关键帧" : "摘要预览封面"}</span>
                        {selectedPreviewFrame ? (
                          <Badge variant="neutral">{formatTimestamp(selectedPreviewFrame.timestampMs)}</Badge>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-6">
                    <h3 className="text-sm text-[var(--muted-foreground)]">简短摘要</h3>
                    <p className="mt-2 leading-8 text-[var(--foreground)]">
                      {selectedContent.summaryShort}
                    </p>
                  </div>

                  <div className="mt-6">
                    <h3 className="text-sm text-[var(--muted-foreground)]">核心要点</h3>
                    <ul className="mt-3 space-y-3">
                      {selectedContent.keyPoints.map((point, index) => (
                        <li key={`${point}-${index}`} className="flex items-start gap-3">
                          <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-sm text-[var(--primary)]">
                            {index + 1}
                          </span>
                          <span className="leading-7 text-[var(--foreground)]">{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6">
                    <h3 className="text-sm text-[var(--muted-foreground)]">详细总结</h3>
                    <p className="mt-2 leading-8 text-[var(--muted-foreground)]">
                      {selectedContent.summaryDetailed}
                    </p>
                  </div>

                  <div className="mt-6 grid gap-4 md:grid-cols-2">
                    <div>
                      <h3 className="text-sm text-[var(--muted-foreground)]">复习价值</h3>
                      <p className="mt-2 leading-8 text-[var(--foreground)]">
                        {selectedContent.recommendedToReview ? "值得复习" : "可作参考"}
                      </p>
                    </div>

                    <div>
                      <h3 className="text-sm text-[var(--muted-foreground)]">实用价值</h3>
                      <p className="mt-2 leading-8 text-[var(--muted-foreground)]">
                        {selectedContent.valueSummary}
                      </p>
                    </div>

                    <div className="md:col-span-2">
                      <h3 className="text-sm text-[var(--muted-foreground)]">建议标签</h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {selectedContent.suggestedTags.map((tag) => (
                          <Badge key={tag} variant="info">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                </Surface>

                {selectedContent.steps && selectedContent.steps.length > 0 ? (
                  <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
                    <h3 className="text-sm text-[var(--muted-foreground)]">操作步骤</h3>
                    <div className="mt-4 space-y-4">
                      {selectedContent.steps.map((step, index) => (
                        <div
                          key={`${step.title}-${step.timestampMs}-${index}`}
                          className="rounded-xl border border-[var(--line)] bg-[var(--secondary)] px-4 py-4"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="text-sm font-medium text-[var(--foreground)]">
                              {index + 1}. {step.title}
                            </div>
                            <Badge variant="neutral">{formatTimestamp(step.timestampMs)}</Badge>
                          </div>
                          <p className="mt-2 text-sm leading-7 text-[var(--muted-foreground)]">
                            {step.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </Surface>
                ) : null}

                {selectedContent.keyScreenshots && selectedContent.keyScreenshots.length > 0 ? (
                  <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
                    <h3 className="text-sm text-[var(--muted-foreground)]">关键截图</h3>
                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                      {selectedContent.keyScreenshots.map((screenshot) => (
                        <div
                          key={`${screenshot.id}-${screenshot.timestampMs}`}
                          className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--secondary)]"
                        >
                          <div className="aspect-[16/10] overflow-hidden bg-[var(--accent)]">
                            <img
                              src={toFileUrl(screenshot.imagePath)}
                              alt={screenshot.description}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="space-y-3 p-4">
                            <div className="flex items-center justify-between gap-3">
                              <Badge variant="info">{formatTimestamp(screenshot.timestampMs)}</Badge>
                              <Badge variant="neutral">{screenshot.frameType}</Badge>
                            </div>
                            <div className="text-sm font-medium text-[var(--foreground)]">
                              {screenshot.description}
                            </div>
                            <div className="text-sm leading-7 text-[var(--muted-foreground)]">
                              OCR：{screenshot.visibleText || "无明显文字"}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Surface>
                ) : null}

                <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm text-[var(--muted-foreground)]">我的笔记</h3>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        记录你的想法、补充信息和后续行动。
                      </p>
                    </div>
                  </div>
                  <textarea
                    value={noteDraft}
                    onChange={(event) => setNoteDraft(event.target.value)}
                    onBlur={() => void updateNote(selectedContent.id, noteDraft)}
                    placeholder="写下你的笔记..."
                    className="mt-4 min-h-28 w-full resize-none rounded-xl border border-[var(--line)] bg-[var(--input-background)] px-4 py-3 text-sm leading-7 text-[var(--foreground)] outline-none"
                  />
                </Surface>

                <Surface className="rounded-2xl border border-[var(--line)] bg-white px-6 py-5 shadow-none">
                  <button
                    type="button"
                    onClick={() => setShowTranscript((current) => !current)}
                    className="flex w-full items-center justify-between text-left"
                  >
                    <span className="text-sm font-medium text-[var(--foreground)]">转写文本</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        showTranscript ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {showTranscript ? (
                    <div className="mt-4 border-t border-[var(--line)] pt-4">
                      <p className="text-sm leading-8 text-[var(--muted-foreground)]">
                        {selectedContent.transcript}
                      </p>
                    </div>
                  ) : null}
                </Surface>
              </>
            ) : (
              <div className="rounded-2xl border border-[var(--line)] bg-white px-6 py-12 text-center text-sm text-[var(--muted-foreground)]">
                请先从左侧收藏夹列表中选择一条内容。
              </div>
            )}
          </div>
        </div>
      </div>

      {showReanalyzePanel && selectedContent ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[rgba(15,23,42,0.18)] p-6 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-white p-6 shadow-xl">
            <div>
              <h3 className="text-lg font-semibold text-[var(--foreground)]">重新分析设置</h3>
              <p className="mt-1 text-sm text-[var(--muted-foreground)]">
                这次只会对当前条目生效，不会改动全局默认值。
              </p>
            </div>

            <div className="mt-6 space-y-4">
              <div>
                <div className="mb-2 text-sm font-medium text-[var(--foreground)]">分析档位</div>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    { value: "default", label: "使用全局默认" },
                    { value: "fast", label: "快速" },
                    { value: "quality", label: "高质量" }
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() =>
                        setReanalyzeOptions((current) => ({
                          ...current,
                          preset: option.value as ReanalyzeContentOptions["preset"]
                        }))
                      }
                      className={`rounded-xl border px-4 py-3 text-left text-sm transition ${
                        reanalyzeOptions.preset === option.value
                          ? "border-[var(--primary-soft)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-[var(--line)] bg-white text-[var(--foreground)]"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-[var(--line)] px-4 py-3 text-sm text-[var(--foreground)]">
                <span>生成关键截图</span>
                <input
                  type="checkbox"
                  checked={Boolean(reanalyzeOptions.includeScreenshots)}
                  onChange={(event) =>
                    setReanalyzeOptions((current) => ({
                      ...current,
                      includeScreenshots: event.target.checked
                    }))
                  }
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-[var(--line)] px-4 py-3 text-sm text-[var(--foreground)]">
                <span>自动导出 Markdown</span>
                <input
                  type="checkbox"
                  checked={Boolean(reanalyzeOptions.exportMarkdown)}
                  onChange={(event) =>
                    setReanalyzeOptions((current) => ({
                      ...current,
                      exportMarkdown: event.target.checked
                    }))
                  }
                />
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="secondary"
                className="rounded-xl border border-[var(--line)] bg-white"
                onClick={() => {
                  setShowReanalyzePanel(false);
                  setReanalyzeOptions(defaultReanalyzeOptions);
                }}
              >
                取消
              </Button>
              <Button
                className="rounded-xl"
                onClick={() => {
                  setShowReanalyzePanel(false);
                  void reanalyzeContent(selectedContent.id, reanalyzeOptions);
                }}
              >
                开始分析
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
