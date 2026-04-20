import { useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronRight,
  Link2,
  RefreshCw,
  TrendingUp
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import type { ContentInsight } from "@/lib/types";
import { useAppStore } from "@/stores/use-app-store";

const platformOptions: Array<{
  value: "douyin" | "bilibili" | "xiaohongshu";
  label: string;
  comingSoon?: boolean;
}> = [
  { value: "douyin", label: "抖音" },
  { value: "bilibili", label: "B站", comingSoon: true },
  { value: "xiaohongshu", label: "小红书", comingSoon: true }
];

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

export function WorkspacePage() {
  const navigate = useNavigate();
  const selectedDate = useAppStore((state) => state.selectedDate);
  const setSelectedDate = useAppStore((state) => state.setSelectedDate);
  const selectedPlatform = useAppStore((state) => state.selectedPlatform);
  const setSelectedPlatform = useAppStore((state) => state.setSelectedPlatform);
  const content = useAppStore((state) => state.content);
  const platforms = useAppStore((state) => state.platforms);
  const syncRecords = useAppStore((state) => state.syncRecords);
  const isSyncing = useAppStore((state) => state.isSyncing);
  const errorMessage = useAppStore((state) => state.errorMessage);
  const syncByDate = useAppStore((state) => state.syncByDate);
  const selectedPlatformContent = useMemo(
    () => content.filter((item) => item.platform === selectedPlatform),
    [content, selectedPlatform]
  );

  const platformStats = useMemo(
    () =>
      platformOptions.map((item) => ({
        ...item,
        count: content.filter((entry) => entry.platform === item.value).length,
        status: platforms.find((entry) => entry.platform === item.value)
      })),
    [content, platforms]
  );
  const topicStats = useMemo(() => {
    return Object.entries(
      selectedPlatformContent.reduce<Record<string, number>>((acc, item) => {
        acc[item.topicCategory] = (acc[item.topicCategory] ?? 0) + 1;
        return acc;
      }, {})
    ).sort((a, b) => b[1] - a[1]);
  }, [selectedPlatformContent]);
  const recommended = selectedPlatformContent
    .filter((item) => item.recommendedToReview)
    .slice(0, 5);
  const selectedRecord =
    syncRecords.find((item) => item.platform === selectedPlatform) ?? syncRecords[0];
  const analyzedCount = selectedPlatformContent.filter(
    (item) => item.analysisStatus === "success"
  ).length;
  const failedCount = selectedPlatformContent.filter((item) => item.analysisStatus === "failed").length;

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <div>
          <h1 className="text-3xl font-semibold text-[var(--foreground)]">工作台</h1>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">查看内容总览并管理同步</p>
        </div>

        <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <div className="text-lg font-medium text-[var(--foreground)]">同步控制</div>
              <div className="mt-1 text-sm text-[var(--muted-foreground)]">
                最近同步时间：{selectedRecord?.lastRunAt ?? "尚未执行同步"}
              </div>
              <div className="mt-1 text-xs text-[var(--muted-foreground)]">
                默认取本次启动应用当天，可按需调整本次同步日期，不会影响内容统计。
              </div>
            </div>

            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <select
                value={selectedPlatform}
                onChange={(event) => {
                  const nextValue = event.target.value as typeof selectedPlatform;
                  setSelectedPlatform(nextValue);
                }}
                className="h-10 min-w-[160px] rounded-xl border border-[var(--line)] bg-[var(--input-background)] px-3 text-sm text-[var(--foreground)] outline-none"
              >
                {platformOptions.map((platform) => (
                  <option
                    key={platform.value}
                    value={platform.value}
                    disabled={platform.comingSoon}
                  >
                    {platform.label}
                    {platform.comingSoon ? "（即将支持）" : ""}
                  </option>
                ))}
              </select>

              <input
                type="date"
                className="h-10 rounded-xl border border-[var(--line)] bg-[var(--input-background)] px-3 text-sm text-[var(--foreground)] outline-none"
                value={selectedDate}
                onChange={(event) => {
                  const nextDate = event.target.value;
                  setSelectedDate(nextDate);
                }}
              />

              <Button onClick={() => void syncByDate(selectedDate)} disabled={isSyncing}>
                <RefreshCw className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing ? "同步中..." : "立即同步"}
              </Button>
            </div>
          </div>
        </Surface>

        {errorMessage ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMessage}
          </div>
        ) : null}

        <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-lg font-medium text-[var(--foreground)]">平台接入状态</div>
              <div className="mt-1 text-sm text-[var(--muted-foreground)]">
                已接入平台数量 {platforms.filter((item) => item.status === "connected").length}
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {platformStats.map((platform) => (
              <div
                key={platform.value}
                className={`rounded-xl border p-4 ${
                  platform.comingSoon
                    ? "border-[var(--line)] bg-[var(--secondary)] opacity-70"
                    : "border-[var(--line)] bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--foreground)]">{platform.label}</span>
                  <Badge
                    variant={
                      platform.status?.status === "connected"
                        ? "success"
                        : platform.comingSoon
                          ? "neutral"
                          : "warning"
                    }
                  >
                    {platform.status?.status === "connected"
                      ? "已连接"
                      : platform.comingSoon
                        ? "即将支持"
                        : platform.status?.status === "expired"
                          ? "已失效"
                          : "未连接"}
                  </Badge>
                </div>
                <div className="mt-4 text-3xl font-semibold text-[var(--foreground)]">
                  {platform.comingSoon ? "-" : platform.count}
                </div>
                <p className="mt-2 text-xs text-[var(--muted-foreground)]">
                  {platform.comingSoon
                    ? "敬请期待"
                    : platform.status?.status === "connected"
                      ? "当前已保存的收藏内容"
                      : platform.status?.status === "expired"
                        ? "登录态已失效，请重新授权"
                      : "请前往设置页完成平台绑定"}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-5">
            <Button
              variant="secondary"
              className="w-full justify-center rounded-xl border border-[var(--line)] bg-white"
              onClick={() => navigate("/settings")}
            >
              <Link2 className="h-4 w-4" />
              管理平台绑定
            </Button>
          </div>
        </Surface>

        <div className="grid gap-6 md:grid-cols-3">
          <MetricCard label="收藏内容总数" value={selectedPlatformContent.length} icon={<TrendingUp className="h-5 w-5 text-[var(--primary)]" />} />
          <MetricCard label="已分析" value={analyzedCount} icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />} />
          <MetricCard label="分析失败" value={failedCount} icon={<AlertCircle className="h-5 w-5 text-[var(--destructive)]" />} />
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
            <div className="text-lg font-medium text-[var(--foreground)]">平台分布</div>
            <div className="mt-5 space-y-4">
              {platformStats.map((platform) => (
                <div key={platform.value}>
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span>{platform.label}</span>
                    <span className="text-[var(--muted-foreground)]">{platform.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--secondary)]">
                    <div
                      className="h-2 rounded-full bg-[var(--primary)] transition-all"
                      style={{ width: `${(platform.count / Math.max(content.length, 1)) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Surface>

          <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
            <div className="text-lg font-medium text-[var(--foreground)]">主题分布</div>
            <div className="mt-5 space-y-4">
              {topicStats.length > 0 ? (
                topicStats.map(([topic, count]) => (
                  <div key={topic}>
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span>{topic}</span>
                      <span className="text-[var(--muted-foreground)]">{count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--secondary)]">
                      <div
                        className="h-2 rounded-full bg-[var(--primary)] transition-all"
                        style={{ width: `${(count / Math.max(selectedPlatformContent.length, 1)) * 100}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-sm text-[var(--muted-foreground)]">当前平台暂无主题分布数据。</div>
              )}
            </div>
          </Surface>

          <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
            <div className="text-lg font-medium text-[var(--foreground)]">推荐优先查看</div>
            <div className="mt-4 space-y-3">
              {recommended.length > 0 ? (
                recommended.map((item) => {
                  const previewImageSrc = getPreviewImageSrc(item);
                  const previewBadge = item.keyScreenshots?.[0]
                    ? "关键帧"
                    : item.coverUrl
                      ? "视频封面"
                      : "暂无预览";

                  return (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--accent)]"
                    >
                      {previewImageSrc ? (
                        <div className="aspect-[16/9] overflow-hidden bg-[var(--secondary)]">
                          <img
                            src={previewImageSrc}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : null}
                      <div className="space-y-3 px-4 py-3">
                        <div className="text-sm font-medium leading-6 text-[var(--foreground)]">
                          {item.title}
                        </div>
                        <p className="text-xs leading-6 text-[var(--muted-foreground)]">
                          {item.summaryShort}
                        </p>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-[var(--muted-foreground)]">{item.authorName}</span>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Badge variant="neutral">{previewBadge}</Badge>
                            <Badge variant="neutral">{item.recommendedReason}</Badge>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-sm text-[var(--muted-foreground)]">当前没有推荐优先查看的内容。</div>
              )}
            </div>
          </Surface>
        </div>

        <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
          <div className="text-lg font-medium text-[var(--foreground)]">最近同步记录</div>
          <div className="mt-4 space-y-2">
            {syncRecords.map((record) => (
              <div
                key={record.id}
                className="flex flex-col gap-3 rounded-xl bg-[var(--secondary)] px-4 py-4 xl:flex-row xl:items-center xl:justify-between"
              >
                <div className="flex flex-wrap items-center gap-4 text-sm">
                  <div className="flex items-center gap-2 text-[var(--muted-foreground)]">
                    <CalendarIcon className="h-4 w-4" />
                    {record.syncDate}
                  </div>
                  <Badge variant="neutral">
                    {record.platform === "douyin"
                      ? "抖音"
                      : record.platform === "bilibili"
                        ? "B站"
                        : "小红书"}
                  </Badge>
                  <span className="text-[var(--muted-foreground)]">同步 {record.totalCount} 条</span>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-emerald-600">成功 {record.successCount}</span>
                  {record.failedCount > 0 ? (
                    <span className="text-[var(--destructive)]">失败 {record.failedCount}</span>
                  ) : null}
                  <div className="flex items-center gap-1 text-[var(--muted-foreground)]">
                    查看详情
                    <ChevronRight className="h-4 w-4" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon
}: {
  label: string;
  value: number;
  icon: ReactNode;
}) {
  return (
    <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
      <div className="text-sm text-[var(--muted-foreground)]">{label}</div>
      <div className="mt-4 flex items-center justify-between">
        <div className="text-3xl font-semibold text-[var(--foreground)]">{value}</div>
        {icon}
      </div>
    </Surface>
  );
}
