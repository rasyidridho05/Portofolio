/** HARDCODED: konten Hero tidak berasal dari CMS (aturan non-negotiable). */
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { ArrowRight, Play } from "lucide-react";
import type { MouseEvent } from "react";
import { ARCHITECTURAL_EASE, scrollToId } from "../../lib/motion";
import { BrandMonogram } from "../BrandMonogram";
import { ghostCta, solidCta } from "./SmartLink";

const LINES = ["Designing sharp", "interfaces,", "built to ship."];

const jump = (id: string) => (e: MouseEvent) => {
  e.preventDefault();
  scrollToId(id);
};

/** Patung UI/UX kaca berlapis 3D (dekoratif, GPU transform, mati saat reduced motion). */
function GlassUiSculpture() {
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const scrollYShift = useTransform(scrollY, [0, 700], [0, -28]);

  const rawRx = useMotionValue(18);
  const rawRy = useMotionValue(-22);
  const rx = useSpring(rawRx, { stiffness: 120, damping: 20 });
  const ry = useSpring(rawRy, { stiffness: 120, damping: 20 });

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    rawRx.set(18 - py * 14);
    rawRy.set(-22 + px * 18);
  };

  const onLeave = () => {
    rawRx.set(18);
    rawRy.set(-22);
  };

  return (
    <div
      aria-hidden="true"
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      className="perspective-1200 relative mx-auto flex h-[24rem] w-full max-w-[27rem] select-none items-center justify-center sm:h-[28rem] lg:h-[31rem]"
    >
      {/* Cahaya ambient metalik di belakang tumpukan kaca */}
      <div className="pointer-events-none absolute inset-6 rounded-full bg-[radial-gradient(circle,rgba(236,238,240,0.16)_0%,rgba(138,141,148,0.05)_45%,transparent_72%)] blur-2xl" />

      <motion.div
        style={
          reduced
            ? { transform: "rotateX(16deg) rotateY(-20deg) rotateZ(10deg)" }
            : { rotateX: rx, rotateY: ry, rotateZ: 10, y: scrollYShift }
        }
        className="preserve-3d relative h-[21rem] w-[16.5rem] will-change-transform sm:h-[24rem] sm:w-[19rem]"
      >
        {/* Lapisan 1 (dasar): Blueprint Wireframe Glass Plate */}
        <div
          style={{ transform: "translateZ(-24px) translateY(28px)" }}
          className="glass-slab bg-blueprint-grid absolute inset-0 rounded-2xl border-white/15 opacity-75"
        >
          <div className="absolute inset-x-5 bottom-5 h-10 rounded-lg border border-white/15" />
          <div className="absolute left-5 top-10 h-14 w-20 rounded-lg border border-white/15" />
        </div>

        {/* Lapisan 2 (tengah): Ribbed Metallic Tech Plate */}
        <div
          style={{ transform: "translateZ(12px) translateY(12px)" }}
          className="glass-slab absolute inset-0 rounded-2xl border-white/25 bg-[#0c0c10]/85 p-4"
        >
          <div className="h-full w-full rounded-xl border border-white/10 bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.04)_0px,rgba(255,255,255,0.04)_1px,transparent_1px,transparent_8px)]" />
        </div>

        {/* Lapisan 3 (utama): Crystal Frosted UI/UX Glass Slab */}
        <div
          style={{ transform: "translateZ(48px)" }}
          className="glass-crystal absolute inset-0 flex flex-col justify-between overflow-hidden rounded-2xl p-5"
        >
          {/* Kilau diagonal kaca */}
          <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rotate-12 bg-gradient-to-br from-white/30 via-white/5 to-transparent blur-xl" />

          {/* Header kaca */}
          <div className="relative flex items-start justify-between">
            <div>
              <p className="font-display text-2xl font-bold tracking-tight text-white">UI/UX</p>
              <p className="mt-0.5 text-[11px] leading-snug text-zinc-300">
                Designing better<br />digital experiences
              </p>
            </div>
            <div className="flex flex-col gap-1 pt-1">
              <span className="h-0.5 w-5 rounded-full bg-white/80" />
              <span className="h-0.5 w-5 rounded-full bg-white/60" />
              <span className="h-0.5 w-3.5 rounded-full bg-white/50" />
            </div>
          </div>

          {/* Grafik gelombang perak di atas grid tipis */}
          <div className="relative my-2 h-20 w-full overflow-hidden rounded-xl border border-white/10 bg-black/25 p-2">
            <svg viewBox="0 0 220 70" className="size-full" fill="none">
              <defs>
                <linearGradient id="glassWave" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ECEEF0" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#ECEEF0" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M0 54 C 32 48, 44 18, 76 34 C 106 50, 128 10, 162 24 C 186 34, 202 44, 220 30 L 220 70 L 0 70 Z"
                fill="url(#glassWave)"
              />
              <path
                d="M0 54 C 32 48, 44 18, 76 34 C 106 50, 128 10, 162 24 C 186 34, 202 44, 220 30"
                stroke="#ECEEF0"
                strokeWidth="1.6"
              />
              <path
                d="M0 44 C 38 22, 62 56, 98 38 C 132 22, 160 54, 220 40"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1"
              />
            </svg>
          </div>

          {/* Baris tengah: Monogram glass tile + tombol Play 3D metalik */}
          <div className="relative flex items-center gap-3">
            <div className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-gradient-to-br from-white/15 via-zinc-900/80 to-black/90 p-2 shadow-inner">
              <BrandMonogram sheen className="size-10" />
            </div>
            <div className="flex flex-1 items-center gap-3">
              <div className="metal-button-3d flex size-11 shrink-0 items-center justify-center rounded-full">
                <Play className="ml-0.5 size-4 fill-canvas text-canvas" />
              </div>
              <div className="flex-1 space-y-1.5">
                <div className="h-2 w-full rounded-full bg-white/45" />
                <div className="h-2 w-4/5 rounded-full bg-white/25" />
                <div className="h-2 w-3/5 rounded-full bg-white/15" />
              </div>
            </div>
          </div>

          {/* Tombol Get Started 3D di dalam kartu kaca */}
          <div className="metal-button-3d relative mt-3 flex h-10 items-center justify-between rounded-full px-4 text-xs font-semibold">
            <span>Get Started</span>
            <ArrowRight className="size-3.5" />
          </div>
        </div>

        {/* Lapisan 4 (mengambang kanan-bawah): Crystal Code Tile */}
        <div
          style={{ transform: "translateZ(78px)" }}
          className="glass-crystal absolute -bottom-5 -right-8 w-36 rounded-xl p-3 sm:-right-12 sm:w-40"
        >
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-white/80">
            <span>{"{"}</span>
            <div className="flex-1 space-y-1.5 py-1">
              <div className="h-1.5 w-4/5 rounded-full bg-white/70" />
              <div className="ml-2 h-1.5 w-3/5 rounded-full bg-white/40" />
              <div className="ml-2 h-1.5 w-4/5 rounded-full bg-white/55" />
              <div className="h-1.5 w-2/5 rounded-full bg-white/30" />
            </div>
            <span className="self-end">{"}"}</span>
          </div>
        </div>

        {/* Lapisan 5 (mengambang kiri-bawah): Tactile 3D Toggle Pod */}
        <div
          style={{ transform: "translateZ(42px)" }}
          className="glass-slab absolute -bottom-8 -left-9 flex gap-1.5 rounded-xl border-white/25 p-2 sm:-left-12"
        >
          {[0, 1, 2].map((dot) => (
            <span
              key={dot}
              className={`size-5 rounded-full border border-white/30 shadow-md ${
                dot === 0
                  ? "bg-gradient-to-br from-white via-zinc-300 to-zinc-600"
                  : dot === 1
                    ? "bg-gradient-to-br from-zinc-400 to-zinc-800"
                    : "bg-zinc-900"
              }`}
            />
          ))}
        </div>
      </motion.div>
    </div>
  );
}

export function HeroSection() {
  return (
    <section className="relative mx-auto flex min-h-svh w-full max-w-7xl flex-col justify-center px-5 pb-24 pt-28 sm:px-8">
      <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-8">
        <div className="relative z-10">
          <div className="glass-button-3d inline-flex items-center gap-2.5 rounded-full px-4 py-1.5">
            <span className="size-2 rounded-full bg-metal-highlight shadow-[0_0_10px_#eceef0]" />
            <p className="eyebrow text-primary">Portfolio · Muhammad Rasyid Ridho</p>
          </div>
          <h1 className="text-hero relative mt-6 font-display font-bold uppercase">
            {LINES.map((line, i) => (
              <span key={line} className="block overflow-hidden pb-[0.06em]">
                {/* Opacity tetap 1: teks terbaca sejak DOM awal (LCP & SEO). */}
                <motion.span
                  className={`block ${i === 2 ? "metal-text" : ""}`}
                  initial={{ y: "55%" }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.65, delay: i * 0.08, ease: ARCHITECTURAL_EASE }}
                >
                  {line}{" "}
                </motion.span>
              </span>
            ))}
          </h1>
          <p className="relative mt-7 max-w-xl text-base text-secondary sm:text-lg">
            UI/UX Designer &amp; Front-End Developer · Based in Indonesia
          </p>
          <div className="relative mt-8 flex flex-col gap-3 sm:flex-row">
            <a href="#work" onClick={jump("work")} className={solidCta}>View Selected Work</a>
            <a href="#contact" onClick={jump("contact")} className={ghostCta}>Start a Project</a>
          </div>
        </div>

        <GlassUiSculpture />
      </div>

      <div aria-hidden className="absolute bottom-6 left-5 flex items-center gap-3 sm:left-8">
        <span className="eyebrow">Scroll</span>
        <span className="h-px w-16 bg-gradient-to-r from-metal-highlight to-transparent" />
      </div>
    </section>
  );
}
