import { BookMarked, LayoutDashboard, LogOut, Settings2 } from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { BrandMark } from "@/components/brand/brand-mark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/use-app-store";

const navigationItems = [
  {
    to: "/workspace",
    label: "工作台",
    icon: LayoutDashboard
  },
  {
    to: "/knowledge",
    label: "知识库",
    icon: BookMarked
  },
  {
    to: "/settings",
    label: "设置",
    icon: Settings2
  }
];

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const session = useAppStore((state) => state.session);
  const logout = useAppStore((state) => state.logout);

  if (location.pathname === "/") {
    return <Outlet />;
  }

  return (
    <div className="flex h-screen bg-[var(--bg)]">
      <aside className="flex w-24 flex-col items-center justify-between border-r border-[var(--line)] bg-[linear-gradient(180deg,#f8f9fc_0%,#f5f7fd_100%)] px-3 py-6">
        <div className="space-y-6">
          <div className="space-y-2 text-center">
            <BrandMark className="mx-auto h-12 w-12 shadow-[0_12px_28px_rgba(39,70,182,0.18)]" />
            <div className="text-[11px] font-semibold tracking-[0.18em] text-[var(--foreground)]">
              藏知
            </div>
          </div>

          <nav className="space-y-3">
            {navigationItems.map((item) => {
              const Icon = item.icon;

              return (
                <NavLink key={item.to} to={item.to} title={item.label}>
                  {({ isActive }) => (
                    <div
                      className={cn(
                        "flex h-12 w-12 items-center justify-center rounded-2xl border transition-colors",
                        isActive
                          ? "border-[rgba(59,91,219,0.08)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-transparent text-[var(--muted-foreground)] hover:border-[var(--line)] hover:bg-white"
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="w-full space-y-3">
          <div className="rounded-2xl border border-[var(--line)] bg-white px-3 py-3 text-center">
            <div className="text-xs font-medium text-[var(--foreground)]">
              {session?.displayName ?? "藏知"}
            </div>
            <div className="mt-1 text-[11px] text-[var(--muted-foreground)]">
              {session?.isLoggedIn ? "已登录" : "未登录"}
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="h-11 w-full rounded-xl border border-transparent px-0 text-[var(--muted-foreground)] hover:border-[var(--line)] hover:bg-white"
            onClick={async () => {
              await logout();
              navigate("/");
            }}
            title="退出登录"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
