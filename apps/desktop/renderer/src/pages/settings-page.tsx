import { type ReactNode } from "react";
import {
  Clapperboard,
  Cpu,
  FileText,
  FolderOpen,
  Link2,
  Mic,
  RefreshCw,
  Unlink,
  User
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import type { SettingsGroup } from "@/lib/types";
import { useAppStore } from "@/stores/use-app-store";

const MANAGED_PATH_SETTING_KEYS = new Set([
  "local_db_path",
  "storage_state_path",
  "douyin_oauth_auth_file_path",
  "obsidian_export_dir"
]);

export function SettingsPage() {
  const session = useAppStore((state) => state.session);
  const platforms = useAppStore((state) => state.platforms);
  const syncLogs = useAppStore((state) => state.syncLogs);
  const syncRecords = useAppStore((state) => state.syncRecords);
  const settingsGroups = useAppStore((state) => state.settingsGroups);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const logout = useAppStore((state) => state.logout);
  const refreshSyncLogs = useAppStore((state) => state.refreshSyncLogs);
  const connectPlatform = useAppStore((state) => state.connectPlatform);
  const disconnectPlatform = useAppStore((state) => state.disconnectPlatform);
  const reauthorizePlatform = useAppStore((state) => state.reauthorizePlatform);
  const syncByDate = useAppStore((state) => state.syncByDate);
  const selectedDate = useAppStore((state) => state.selectedDate);
  const platformActionId = useAppStore((state) => state.platformActionId);
  const errorMessage = useAppStore((state) => state.errorMessage);
  const reanalyzeIncompleteContent = useAppStore((state) => state.reanalyzeIncompleteContent);

  const latestRecord = syncRecords[0];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-5xl space-y-6 px-6 py-6">
        <div>
          <h1 className="text-3xl font-semibold text-[var(--foreground)]">设置</h1>
          <p className="mt-2 text-sm text-[var(--muted-foreground)]">
            配置账号、平台绑定和服务设置
          </p>
        </div>

        {errorMessage ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMessage}
          </div>
        ) : null}

        <SettingGroupCard
          title="视频理解设置"
          icon={<Clapperboard className="h-5 w-5" />}
          group={settingsGroups.find((group) => group.id === "video-analysis")}
          onUpdate={updateSetting}
        />

        <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
          <div className="flex items-center gap-2 text-lg font-medium text-[var(--foreground)]">
            <User className="h-5 w-5" />
            藏知账号与安全
          </div>
          <div className="mt-5 flex items-center justify-between rounded-xl border border-[var(--line)] bg-white px-4 py-4">
            <div>
              <p className="text-sm font-medium text-[var(--foreground)]">当前登录账号</p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                {session?.displayName ?? "本地用户"} · {session?.lastLoginAt ?? "尚未登录"}
              </p>
            </div>
            <Button
              variant="secondary"
              className="rounded-xl border border-[var(--line)] bg-white"
              onClick={() => void logout()}
            >
              退出登录
            </Button>
          </div>
        </Surface>

        <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
          <div className="flex items-center gap-2 text-lg font-medium text-[var(--foreground)]">
            <Link2 className="h-5 w-5" />
            内容平台绑定管理
          </div>
          <div className="mt-5 space-y-4">
            {platforms.map((platform, index) => (
              <div key={platform.id}>
                {index > 0 ? <div className="mb-4 border-t border-[var(--line)]" /> : null}
                <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                      <span className="text-sm font-medium">{platform.label}</span>
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-[var(--foreground)]">{platform.label}</p>
                        <Badge
                          variant={
                            platform.status === "connected"
                              ? "success"
                              : platform.status === "coming-soon"
                                ? "neutral"
                                : "warning"
                          }
                        >
                          {platform.status === "connected"
                            ? "已连接"
                            : platform.status === "expired"
                              ? "已失效"
                              : platform.status === "coming-soon"
                                ? "即将支持"
                                : "未连接"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        {platform.description}
                      </p>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        {platform.accountName
                          ? `绑定账号：${platform.accountName}`
                          : "当前还没有绑定账号"}
                        {platform.lastSyncAt ? ` · 最近同步：${platform.lastSyncAt}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {platform.status === "connected" ? (
                      <>
                        <Button
                          variant="secondary"
                          className="rounded-xl border border-[var(--line)] bg-white"
                          disabled={platformActionId === platform.platform || !platform.canSync}
                          onClick={() => void syncByDate(selectedDate)}
                        >
                          <RefreshCw className="h-4 w-4" />
                          手动同步
                        </Button>
                        <Button
                          variant="secondary"
                          className="rounded-xl border border-[var(--line)] bg-white"
                          disabled={platformActionId === platform.platform || !platform.canDisconnect}
                          onClick={() => void reauthorizePlatform(platform.platform)}
                        >
                          重新授权
                        </Button>
                        <Button
                          variant="secondary"
                          className="rounded-xl border border-[var(--line)] bg-white"
                          disabled={platformActionId === platform.platform || !platform.canDisconnect}
                          onClick={() => void disconnectPlatform(platform.platform)}
                        >
                          <Unlink className="h-4 w-4" />
                          解除绑定
                        </Button>
                      </>
                    ) : platform.status === "coming-soon" ? (
                      <Button variant="secondary" className="rounded-xl border border-[var(--line)] bg-white" disabled>
                        暂不可用
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        className="rounded-xl border border-[var(--line)] bg-white"
                        disabled={platformActionId === platform.platform || !platform.canConnect}
                        onClick={() => void connectPlatform(platform.platform)}
                      >
                        立即绑定
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Surface>

        <SettingGroupCard
          title="AI 服务设置"
          icon={<Cpu className="h-5 w-5" />}
          group={settingsGroups.find((group) => group.id === "ai")}
          onUpdate={updateSetting}
        />

        <SettingGroupCard
          title="转写服务设置"
          icon={<Mic className="h-5 w-5" />}
          group={settingsGroups.find((group) => group.id === "asr")}
          onUpdate={updateSetting}
        />

        <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
          <div className="flex items-center gap-2 text-lg font-medium text-[var(--foreground)]">
            <FolderOpen className="h-5 w-5" />
            本地存储设置
          </div>
          <div className="mt-5 space-y-4">
            {settingsGroups
              .find((group) => group.id === "storage")
              ?.items.map((item) => (
                <div key={`${item.key}:${item.value}`} className="space-y-2">
                  <div className="text-sm font-medium text-[var(--foreground)]">{item.label}</div>
                  <Input
                    readOnly
                    defaultValue={item.value}
                    className="bg-[var(--secondary)] text-[var(--muted-foreground)] focus:border-[var(--line)] focus:bg-[var(--secondary)] focus:ring-0"
                  />
                  <p className="text-xs text-[var(--muted-foreground)]">{item.helper}</p>
                </div>
              ))}

            <div className="flex items-center justify-between rounded-xl bg-[var(--accent)] px-4 py-4">
              <div>
                <p className="text-sm font-medium text-[var(--foreground)]">当前数据库概览</p>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                  {latestRecord?.totalCount ?? 0} 条最近同步内容
                </p>
              </div>
              <span className="text-lg font-semibold text-[var(--foreground)]">
                {settingsGroups
                  .find((group) => group.id === "storage")
                  ?.items.find((item) => item.key === "local_db_path")
                  ?.value
                  ? "SQLite"
                  : "-"}
              </span>
            </div>
          </div>
        </Surface>

        <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
          <div className="flex items-center gap-2 text-lg font-medium text-[var(--foreground)]">
            <FileText className="h-5 w-5" />
            日志与排查
          </div>
          <div className="mt-5 space-y-3">
            <Button
              variant="secondary"
              className="w-full justify-start rounded-xl border border-[var(--line)] bg-white"
              onClick={() => void refreshSyncLogs()}
            >
              打开同步日志
            </Button>
            <Button
              variant="secondary"
              className="w-full justify-start rounded-xl border border-[var(--line)] bg-white"
              onClick={() => void reanalyzeIncompleteContent()}
            >
              重跑未完成摘要
            </Button>
          </div>

          <div className="mt-5 space-y-3">
            {syncLogs.slice(0, 8).map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--secondary)] px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                  <Badge
                    variant={
                      log.level === "error"
                        ? "danger"
                        : log.level === "warning"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {log.level}
                  </Badge>
                  <span>{log.phase}</span>
                  <span>{log.createdAt}</span>
                </div>
                <p className="mt-2 text-sm text-[var(--foreground)]">{log.message}</p>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}

function SettingGroupCard({
  title,
  icon,
  group,
  onUpdate
}: {
  title: string;
  icon: ReactNode;
  group: SettingsGroup | undefined;
  onUpdate: (payload: { groupId: string; key: string; value: string }) => Promise<void>;
}) {
  if (!group) {
    return null;
  }

  return (
    <Surface className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-none">
      <div className="flex items-center gap-2 text-lg font-medium text-[var(--foreground)]">
        {icon}
        {title}
      </div>
      <div className="mt-5 space-y-4">
        {group.items.map((item) => {
          const isManagedPath = MANAGED_PATH_SETTING_KEYS.has(item.key);

          return (
            <div key={`${item.key}:${item.value}`} className="space-y-2">
              <div className="text-sm font-medium text-[var(--foreground)]">{item.label}</div>
              <Input
                type={/api_key|token|secret/i.test(item.key) ? "password" : "text"}
                readOnly={isManagedPath}
                defaultValue={item.value}
                className={
                  isManagedPath
                    ? "bg-[var(--secondary)] text-[var(--muted-foreground)] focus:border-[var(--line)] focus:bg-[var(--secondary)] focus:ring-0"
                    : undefined
                }
                onBlur={(event) => {
                  if (isManagedPath) {
                    return;
                  }

                  const nextValue = event.target.value.trim();

                  if (nextValue !== item.value) {
                    void onUpdate({
                      groupId: group.id,
                      key: item.key,
                      value: nextValue
                    });
                  }
                }}
              />
              <p className="text-xs text-[var(--muted-foreground)]">{item.helper}</p>
            </div>
          );
        })}
      </div>
    </Surface>
  );
}
