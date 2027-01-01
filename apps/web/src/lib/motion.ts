export const ARCHITECTURAL_EASE = [0.22, 1, 0.36, 1] as const;

export function scrollToId(id: string): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
}
