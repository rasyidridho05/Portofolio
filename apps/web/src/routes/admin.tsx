import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Navigate, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { ExternalLink, FileText, FolderKanban, Image, Inbox, LayoutDashboard, LogOut, Menu, Search, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { BrandMonogram } from "../components/BrandMonogram";
import { CommandPalette } from "../components/admin/CommandPalette";
import { meQuery } from "../components/admin/hooks";
import { Button } from "../components/ui/button";
import { Modal } from "../components/ui/modal";
import { ApiError, request } from "../lib/api";

export const Route = createFileRoute("/admin")({ component: AdminLayout });

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard },
  { to: "/admin/pages", label: "Pages", icon: FileText },
  { to: "/admin/projects", label: "Projects", icon: FolderKanban },
  { to: "/admin/media", label: "Media", icon: Image },
  { to: "/admin/messages", label: "Messages", icon: Inbox },
  { to: "/admin/settings", label: "Settings", icon: Settings },
] as const;

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin" className="space-y-1">
      {NAV.map(({ to, label, icon: Icon }) => (
        <Link key={to} to={to} onClick={onNavigate} activeOptions={{ exact: to === "/admin" }} className="flex min-h-10 items-center gap-3 rounded-sm px-3 text-sm text-secondary" activeProps={{ className: "bg-elevated !text-primary" }}>
          <Icon aria-hidden className="size-4" /> {label}
        </Link>
      ))}
      <a href="/" target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-3 rounded-sm px-3 text-sm text-secondary">
        <ExternalLink aria-hidden className="size-4" /> Lihat situs
      </a>
    </nav>
  );
}

function AdminLayout() {
  const me = useQuery(meQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/login" replace />;
  if (!me.data) return <p role="status" className="p-6 text-secondary">{me.error ? `Gagal memeriksa sesi: ${me.error.message}` : "Memeriksa sesi…"}</p>;

  const logout = async () => {
    await request("/auth/logout", { method: "POST" });
    qc.removeQueries({ queryKey: ["admin"] });
    qc.removeQueries({ queryKey: ["me"] });
    await navigate({ to: "/login" });
  };
  const crumbs = path.split("/").filter(Boolean).map((part) => (/^[0-9a-f-]{36}$/.test(part) ? "halaman" : part));

  return (
    <>
    <div className="min-h-svh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-svh overflow-y-auto border-r border-hairline bg-surface p-3 md:block">
        <div className="mb-4 flex items-center gap-2 px-2"><BrandMonogram className="size-8" /><span className="font-display font-semibold">CMS</span></div>
        <SideNav />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-hairline bg-canvas px-3 py-2">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Buka menu" onClick={() => setDrawer(true)}><Menu className="size-5" /></Button>
          <p className="eyebrow min-w-0 flex-1 truncate">{crumbs.join(" / ")}</p>
          <Button variant="outline" onClick={() => setPalette(true)} aria-label="Command palette"><Search className="size-4" /><kbd className="hidden font-mono text-xs sm:inline">Ctrl/⌘ K</kbd></Button>
          <Button variant="ghost" size="icon" aria-label="Logout" onClick={() => void logout()}><LogOut className="size-4" /></Button>
        </header>
        <main className="p-4 md:p-8"><Outlet /></main>
      </div>
    </div>
    <Modal open={drawer} onClose={() => setDrawer(false)} title="Menu" side="left"><SideNav onNavigate={() => setDrawer(false)} /></Modal>
    <CommandPalette open={palette} onClose={() => setPalette(false)} onLogout={() => void logout()} />
    <Toaster theme="dark" position="bottom-right" />
    </>
  );
}
