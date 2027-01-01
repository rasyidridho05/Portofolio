import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import type { NavItem } from "../../lib/api";
import { ARCHITECTURAL_EASE } from "../../lib/motion";
import { bootstrapQuery } from "../../lib/queries";
import { DynamicPageView, HomeView, NotFoundView, ProjectView } from "../../views/PublicViews";
import { BrandMonogram } from "../BrandMonogram";
import { SmartLink } from "./SmartLink";

const href = (item: NavItem) => (item.slug === "home" ? "/" : `/${item.slug}`);

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  return <motion.div aria-hidden style={{ scaleX }} className="fixed inset-x-0 top-0 z-50 h-px origin-left bg-metal-highlight" />;
}

function Navbar({ items, path, brand }: { items: NavItem[]; path: string; brand: string }) {
  const [open, setOpen] = useState(false);
  const active = (item: NavItem) => (item.slug === "home" ? path === "/" : path === href(item) || path.startsWith(`${href(item)}/`));
  const links = (mobile: boolean) =>
    items.map((item) => (
      <li key={item.slug}>
        <SmartLink href={href(item)} className={`relative flex min-h-11 items-center px-4 text-sm ${active(item) ? "text-primary" : "text-secondary hover:text-primary"}`}>
          <span onClick={() => setOpen(false)} className="w-full">{item.title}</span>
          {active(item) && <motion.span layoutId={mobile ? "nav-mobile" : "nav"} className="absolute inset-x-4 bottom-1.5 h-px bg-metal-highlight" />}
        </SmartLink>
      </li>
    ));
  return (
    <header className="glass-nav fixed inset-x-3 top-3 z-40 mx-auto max-w-6xl rounded-2xl">
      <nav aria-label="Utama" className="flex items-center justify-between px-3 py-1">
        <Link to="/" aria-label={`${brand} — beranda`} className="flex size-11 items-center justify-center">
          <BrandMonogram sheen className="size-8" />
        </Link>
        <ul className="hidden md:flex">{links(false)}</ul>
        <button type="button" className="flex size-11 items-center justify-center md:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
      </nav>
      {open && <ul className="border-t border-hairline p-2 md:hidden">{links(true)}</ul>}
    </header>
  );
}

// Dirender dari path (bukan <Outlet/>) agar halaman lama tetap utuh selama animasi keluar.
function View({ path }: { path: string }) {
  if (path === "/") return <HomeView />;
  const [first = "", second, ...rest] = path.slice(1).split("/");
  if (first === "projects" && second && rest.length === 0) return <ProjectView slug={second} />;
  if (second === undefined) return <DynamicPageView slug={first} />;
  return <NotFoundView />;
}

export function PublicShell() {
  const path = useRouterState({ select: (s) => s.location.pathname.replace(/(.)\/$/, "$1") });
  const { data } = useQuery(bootstrapQuery);
  const settings = data?.settings;
  const brand = settings?.brand_name ?? "Muhammad Rasyid Ridho";

  return (
    <div className="bg-ribbed-metal relative min-h-svh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-20 focus:z-50 focus:bg-elevated focus:p-3">Lewati ke konten</a>
      <ScrollProgress />
      <Navbar items={data?.nav ?? []} path={path} brand={brand} />
      <main id="main" className="relative min-h-svh">
        <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo(0, 0)}>
          <motion.div key={path} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.24, ease: ARCHITECTURAL_EASE }}>
            <View path={path} />
          </motion.div>
        </AnimatePresence>
      </main>
      <footer className="glass-slab border-x-0 border-b-0">
        <div className="mx-auto max-w-7xl space-y-6 px-5 py-12 sm:px-8">
          <p className="font-display text-xl">{settings?.availability_text}</p>
          <ul className="flex flex-wrap gap-x-6">
            {data?.footer.map((item) => (
              <li key={item.slug}><SmartLink href={href(item)} className="inline-flex min-h-11 items-center text-sm text-secondary hover:text-primary">{item.title}</SmartLink></li>
            ))}
            {settings?.social_links.map((l) => (
              <li key={l.label}><SmartLink href={l.url} className="inline-flex min-h-11 items-center text-sm text-secondary hover:text-primary">{l.label}</SmartLink></li>
            ))}
            {settings?.public_email && (
              <li><SmartLink href={`mailto:${settings.public_email}`} className="inline-flex min-h-11 items-center text-sm text-secondary hover:text-primary">{settings.public_email}</SmartLink></li>
            )}
          </ul>
          <p className="eyebrow">© {new Date().getFullYear()} {brand}{settings?.footer_note ? ` · ${settings.footer_note}` : ""}</p>
        </div>
      </footer>
    </div>
  );
}
