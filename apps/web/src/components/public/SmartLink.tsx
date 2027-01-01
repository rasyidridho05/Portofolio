import { useRouter } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";

/** Path internal dinavigasikan lewat router; lainnya tautan biasa. */
export function SmartLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  const router = useRouter();
  const external = /^https?:\/\//i.test(href);
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || !href.startsWith("/") || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    router.history.push(href);
  };
  return (
    <a href={href} className={className} onClick={onClick} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  );
}

export const solidCta =
  "metal-button-3d inline-flex min-h-11 items-center justify-center rounded-full px-6 text-sm font-semibold transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0";
export const ghostCta =
  "glass-button-3d inline-flex min-h-11 items-center justify-center rounded-full px-6 text-sm font-semibold text-primary transition-transform duration-200 hover:-translate-y-0.5 hover:border-metal-highlight/45 active:translate-y-0";
