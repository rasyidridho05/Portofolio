/** Wrapper 3D glass tilt berbasis GPU transform (rotateX/rotateY) + sheen reflektif.
 *  Otomatis nonaktif ketika pengguna mengaktifkan prefers-reduced-motion. */
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import type { MouseEvent, ReactNode } from "react";
import { cn } from "../../lib/utils";

interface Props {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

export function GlassTilt({ children, className, maxTilt = 7 }: Props) {
  const reduced = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(20);
  const glareOpacity = useMotionValue(0);

  const rotateX = useSpring(rawX, { stiffness: 220, damping: 24, mass: 0.6 });
  const rotateY = useSpring(rawY, { stiffness: 220, damping: 24, mass: 0.6 });
  const sheen = useMotionTemplate`radial-gradient(320px circle at ${glareX}% ${glareY}%, rgba(236, 238, 240, 0.16), transparent 65%)`;

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawX.set((0.5 - py) * maxTilt * 2);
    rawY.set((px - 0.5) * maxTilt * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
    glareOpacity.set(1);
  };

  const onLeave = () => {
    rawX.set(0);
    rawY.set(0);
    glareOpacity.set(0);
  };

  return (
    <div className={cn("perspective-1200", className)}>
      <motion.div
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        style={reduced ? undefined : { rotateX, rotateY, transformStyle: "preserve-3d" }}
        className="relative h-full will-change-transform"
      >
        {children}
        {!reduced && (
          <motion.div
            aria-hidden
            style={{ background: sheen, opacity: glareOpacity }}
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          />
        )}
      </motion.div>
    </div>
  );
}
