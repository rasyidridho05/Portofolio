import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { ARCHITECTURAL_EASE } from "../../lib/motion";

/** Bungkus unit kecil (judul, kartu): elemen yang terlalu tinggi tak pernah mencapai amount 0.15. */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.5, ease: ARCHITECTURAL_EASE }}
    >
      {children}
    </motion.div>
  );
}
