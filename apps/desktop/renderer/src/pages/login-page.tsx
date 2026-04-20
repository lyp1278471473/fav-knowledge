import { useNavigate } from "react-router-dom";
import { BrandLockup } from "@/components/brand/brand-lockup";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/use-app-store";

export function LoginPage() {
  const navigate = useNavigate();
  const title = import.meta.env.VITE_APP_TITLE ?? "藏知";
  const session = useAppStore((state) => state.session);
  const login = useAppStore((state) => state.login);
  const isInitializing = useAppStore((state) => state.isInitializing);
  const isLoggingIn = useAppStore((state) => state.isLoggingIn);
  const errorMessage = useAppStore((state) => state.errorMessage);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[linear-gradient(135deg,#f6f8ff_0%,#fbfcff_45%,rgba(59,91,219,0.12)_100%)] px-4">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-[10%] h-72 w-72 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(76,110,245,0.14),transparent_68%)] blur-3xl" />
        <div className="absolute bottom-[-8%] right-[-6%] h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(244,182,72,0.12),transparent_70%)] blur-3xl" />
      </div>

      <div className="relative w-full max-w-lg space-y-8 text-center">
        <div className="space-y-5">
          <div className="inline-flex rounded-full border border-[rgba(59,91,219,0.12)] bg-white/80 px-3 py-1 text-xs font-medium uppercase tracking-[0.16em] text-[var(--brand)]">
            Local Knowledge Companion
          </div>

          <BrandLockup
            align="center"
            size="hero"
            title={title}
            subtitle="把分散收藏整理成可搜索、可复用、可沉淀的知识卡片。"
            className="justify-center"
          />

          <p className="mx-auto max-w-md text-sm leading-7 text-[var(--muted-foreground)]">
            从抖音收藏开始，逐步沉淀成你的个人知识资产。数据保存在本地，模型能力由你自己配置。
          </p>
        </div>

        <div className="space-y-4 pt-3">
          <Button
            onClick={async () => {
              const success = await login();

              if (success) {
                navigate("/workspace");
              }
            }}
            className="h-12 w-full text-base"
            size="lg"
            disabled={isInitializing || isLoggingIn}
          >
            {isLoggingIn ? "登录中..." : session?.isLoggedIn ? "进入工作台" : "登录藏知"}
          </Button>

          <p className="text-sm text-[var(--muted-foreground)]">
            当前支持绑定抖音，后续将扩展到更多内容平台。
          </p>

          {session?.isLoggedIn ? (
            <p className="text-sm text-[var(--primary)]">
              当前账号：{session.displayName ?? "本地用户"}，最近登录
              {session.lastLoginAt ?? "刚刚"}
            </p>
          ) : null}

          {errorMessage ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm text-rose-700">
              {errorMessage}
            </div>
          ) : null}
        </div>

        <div className="pt-4 text-xs text-[var(--muted-foreground)]">
          <p>所有数据默认保存在程序目录附近，便于迁移与备份。</p>
        </div>
      </div>
    </div>
  );
}
