import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { useId, useState } from "react";
import type { Project } from "../../lib/api";
import { ARCHITECTURAL_EASE } from "../../lib/motion";
import { GlassTilt } from "./GlassTilt";
import { Reveal } from "./Reveal";

const SPAN: Record<Project["bento_span"], string> = {
  large: "md:col-span-4 md:row-span-2",
  medium: "md:col-span-3",
  small: "md:col-span-2",
};

function Card({ project }: { project: Project }) {
  const meta = [project.category, project.year > 0 ? String(project.year) : ""].filter(Boolean).join(" · ");
  return (
    <GlassTilt className="h-full" maxTilt={5}>
      <Link
        to="/projects/$projectSlug"
        params={{ projectSlug: project.slug }}
        className="glass-slab glass-slab-interactive group relative flex h-full min-h-56 flex-col justify-end overflow-hidden rounded-2xl p-6"
      >
        {project.thumbnail_url && (
          <>
            <img
              src={project.thumbnail_url}
              alt={project.thumbnail_alt ?? ""}
              loading="lazy"
              className="absolute inset-0 size-full object-cover opacity-55 transition-transform duration-500 group-hover:scale-[1.04]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/75 to-canvas/10" />
          </>
        )}
        <div className="relative">
          {meta && (
            <p className="eyebrow inline-block rounded-full border border-metallic bg-canvas/60 px-2.5 py-0.5 backdrop-blur-md">
              {meta}
            </p>
          )}
          <h3 className={`mt-3 break-words font-display font-semibold tracking-tight ${project.bento_span === "large" ? "text-3xl md:text-5xl" : "text-2xl"}`}>
            {project.title}
          </h3>
          {project.summary && <p className="mt-2 line-clamp-2 text-sm text-secondary">{project.summary}</p>}
          {project.tech_stack.length > 0 && <p className="eyebrow mt-3 line-clamp-1">{project.tech_stack.join(" / ")}</p>}
        </div>
      </Link>
    </GlassTilt>
  );
}

export function ProjectGrid({ projects, showFilter }: { projects: Project[]; showFilter: boolean }) {
  const id = useId();
  const [category, setCategory] = useState("All");
  const categories = ["All", ...new Set(projects.map((p) => p.category).filter(Boolean))];
  const shown = category === "All" ? projects : projects.filter((p) => p.category === category);

  return (
    <>
      {showFilter && categories.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter kategori">
          {categories.map((c) => (
            <button key={c} type="button" aria-pressed={c === category} onClick={() => setCategory(c)} className="relative min-h-11 px-4 text-sm">
              {c}
              {c === category && <motion.span layoutId={`${id}-filter`} className="absolute inset-x-3 bottom-1 h-px bg-metal-highlight" />}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-flow-dense auto-rows-[minmax(14rem,auto)] gap-3 md:grid-cols-6">
        <AnimatePresence mode="popLayout" initial={false}>
          {shown.map((p) => (
            <motion.div key={p.id} className={SPAN[p.bento_span]} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: ARCHITECTURAL_EASE }}>
              <Reveal className="h-full">
                <Card project={p} />
              </Reveal>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {shown.length === 0 && <p className="text-secondary">Belum ada proyek untuk ditampilkan.</p>}
    </>
  );
}
