/** Merender blok CMS. Hero sengaja TIDAK ada di sini. Dipakai juga oleh Preview admin. */
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Code2, Cpu, Database, Layers, PenTool, Plus, Smartphone, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import Markdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import type { Section } from "../../lib/api";
import { isBlockType, schemas, type BlockData, type BlockType } from "../../lib/blocks";
import { ARCHITECTURAL_EASE } from "../../lib/motion";
import { projectsQuery } from "../../lib/queries";
import { ContactForm } from "./ContactForm";
import { GlassTilt } from "./GlassTilt";
import { ProjectGrid } from "./ProjectGrid";
import { Reveal } from "./Reveal";
import { ghostCta, SmartLink, solidCta } from "./SmartLink";

const ICONS: Record<string, LucideIcon> = { code: Code2, "pen-tool": PenTool, database: Database, smartphone: Smartphone, cpu: Cpu, layers: Layers };

function Shell({ id, index, title, children }: { id?: string; index: number; title?: string; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto w-full max-w-7xl scroll-mt-24 border-t border-hairline px-5 py-16 sm:px-8 md:py-24">
      {title && (
        <Reveal className="mb-10">
          <p className="eyebrow">{String(index + 1).padStart(2, "0")}</p>
          <h2 className="text-section mt-2 break-words font-display font-semibold">{title}</h2>
        </Reveal>
      )}
      {children}
    </section>
  );
}

function Projects({ data }: { data: BlockData<"bento_projects"> }) {
  const { data: all, isPending, isError } = useQuery(projectsQuery);
  if (isPending) return <p className="text-secondary" role="status">Memuat proyek…</p>;
  if (isError) return <p className="text-secondary" role="status">Proyek gagal dimuat.</p>;
  let shown =
    data.mode === "manual_ids"
      ? data.project_ids.flatMap((id) => all.filter((p) => p.id === id))
      : all.filter((p) => data.mode !== "featured" || p.is_featured);
  if (data.category) shown = shown.filter((p) => p.category === data.category);
  return <ProjectGrid projects={shown.slice(0, data.limit ?? shown.length)} showFilter={data.show_filter} />;
}

function Faq({ items }: { items: BlockData<"faq_accordion">["items"] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="border-t border-hairline">
      {items.map((item, i) => (
        <div key={item.question} className="border-b border-hairline">
          <h3>
            <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex min-h-14 w-full items-center justify-between gap-4 py-3 text-left font-display text-lg">
              {item.question}
              <Plus aria-hidden className={`size-5 shrink-0 transition-transform ${open === i ? "rotate-45" : ""}`} />
            </button>
          </h3>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.p initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease: ARCHITECTURAL_EASE }} className="whitespace-pre-line pb-5 text-secondary">
                {item.answer}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}

const card = "glass-slab glass-slab-interactive h-full rounded-2xl p-6";

function Block({ type, raw, index, id }: { type: BlockType; raw: unknown; index: number; id?: string }) {
  switch (type) {
    case "rich_text": {
      const p = schemas.rich_text.safeParse(raw);
      if (!p.success) return null;
      const d = p.data;
      const H = d.heading ? "h3" : "h2";
      return (
        <Shell id={id} index={index} title={d.heading || undefined}>
          <Reveal className="max-w-3xl">
            {d.subheading && <p className="mb-4 text-xl">{d.subheading}</p>}
            <div className="markdown text-secondary">
              {/* react-markdown mengabaikan HTML mentah; rehype-sanitize sebagai lapisan kedua. */}
              <Markdown skipHtml rehypePlugins={[rehypeSanitize]} components={{ h1: ({ children }) => <H>{children}</H>, h2: ({ children }) => <H>{children}</H> }}>
                {d.markdown}
              </Markdown>
            </div>
            {d.cta && <SmartLink href={d.cta.href} className={`${ghostCta} mt-6`}>{d.cta.label}</SmartLink>}
          </Reveal>
        </Shell>
      );
    }
    case "bento_projects": {
      const p = schemas.bento_projects.safeParse(raw);
      return p.success ? <Shell id={id} index={index} title={p.data.title}><Projects data={p.data} /></Shell> : null;
    }
    case "capabilities_grid": {
      const p = schemas.capabilities_grid.safeParse(raw);
      if (!p.success) return null;
      return (
        <Shell id={id} index={index} title={p.data.title}>
          <ul className="grid gap-3 md:grid-cols-3">
            {p.data.items.map((item, i) => {
              const Icon = ICONS[item.icon] ?? Layers;
              return (
                <li key={i}>
                  <GlassTilt className="h-full" maxTilt={6}>
                    <Reveal className={card}>
                      <div className="glass-button-3d inline-flex size-11 items-center justify-center rounded-xl">
                        <Icon aria-hidden className="size-5 text-metal-highlight" />
                      </div>
                      <h3 className="mt-4 font-display text-xl font-semibold">{item.title}</h3>
                      <p className="mt-2 text-sm text-secondary">{item.description}</p>
                      <p className="eyebrow mt-4">{item.tags.join(" / ")}</p>
                    </Reveal>
                  </GlassTilt>
                </li>
              );
            })}
          </ul>
        </Shell>
      );
    }
    case "experience_timeline": {
      const p = schemas.experience_timeline.safeParse(raw);
      if (!p.success) return null;
      return (
        <Shell id={id} index={index} title={p.data.title}>
          <ol>
            {p.data.items.map((item, i) => (
              <li key={i}>
                <Reveal className="grid gap-2 border-t border-hairline py-6 md:grid-cols-[12rem_1fr]">
                  <p className="eyebrow">{item.period}</p>
                  <div>
                    <h3 className="font-display text-xl font-semibold">{item.role || item.organization}</h3>
                    {item.role && <p className="text-secondary">{item.organization}</p>}
                    {item.summary && <p className="mt-2 text-sm text-secondary">{item.summary}</p>}
                    {item.url && <SmartLink href={item.url} className="mt-2 inline-flex min-h-6 text-sm underline">Selengkapnya</SmartLink>}
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </Shell>
      );
    }
    case "stats_row": {
      const p = schemas.stats_row.safeParse(raw);
      if (!p.success) return null;
      return (
        <Shell id={id} index={index} title={p.data.title || undefined}>
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {p.data.items.map((s, i) => (
              <Reveal key={i} className="glass-slab flex flex-col-reverse rounded-2xl p-5">
                <dt className="eyebrow mt-1">{s.label}</dt>
                <dd className="metal-text text-page font-display font-bold">{s.value}{s.suffix}</dd>
              </Reveal>
            ))}
          </dl>
        </Shell>
      );
    }
    case "tech_cert_grid": {
      const p = schemas.tech_cert_grid.safeParse(raw);
      if (!p.success) return null;
      return (
        <Shell id={id} index={index} title={p.data.title}>
          <div className="grid gap-3 md:grid-cols-2">
            {p.data.groups.map((g, i) => (
              <Reveal key={i} className={card}>
                <h3 className="eyebrow">{g.name}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {g.items.map((t) => <li key={t} className="rounded-sm border border-metallic px-3 py-1 text-sm">{t}</li>)}
                </ul>
              </Reveal>
            ))}
          </div>
          <ul className="mt-6">
            {p.data.certifications.map((c, i) => (
              <li key={i}>
                <Reveal className="flex flex-wrap items-baseline justify-between gap-2 border-t border-hairline py-4">
                  <h3 className="font-display">{c.url ? <SmartLink href={c.url} className="underline">{c.name}</SmartLink> : c.name}</h3>
                  <p className="eyebrow">{[c.issuer, c.year].filter(Boolean).join(" · ")}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </Shell>
      );
    }
    case "media_showcase": {
      const p = schemas.media_showcase.safeParse(raw);
      if (!p.success) return null;
      const { layout, items, title } = p.data;
      const wrap = layout === "slider" ? "flex snap-x gap-3 overflow-x-auto pb-3" : layout === "two_col" ? "grid gap-3 md:grid-cols-2" : "grid gap-3";
      return (
        <Shell id={id} index={index} title={title || undefined}>
          <div className={wrap} {...(layout === "slider" ? { tabIndex: 0, role: "region", "aria-label": title || "Galeri" } : {})}>
            {items.map((m, i) => (
              <figure key={i} className={layout === "slider" ? "w-[85%] shrink-0 snap-start md:w-[60%]" : ""}>
                {/\.(mp4|webm)(\?|$)/i.test(m.url) ? (
                  <video src={m.url} controls preload="metadata" aria-label={m.alt} className="w-full rounded-md border border-hairline" />
                ) : (
                  <img src={m.url} alt={m.alt} loading="lazy" className="w-full rounded-md border border-hairline" />
                )}
                {m.caption && <figcaption className="eyebrow mt-2">{m.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </Shell>
      );
    }
    case "faq_accordion": {
      const p = schemas.faq_accordion.safeParse(raw);
      return p.success ? <Shell id={id} index={index} title={p.data.title}><Faq items={p.data.items} /></Shell> : null;
    }
    case "cta_banner": {
      const p = schemas.cta_banner.safeParse(raw);
      if (!p.success) return null;
      const d = p.data;
      return (
        <Shell id={id} index={index}>
          <Reveal className="glass-slab overflow-hidden rounded-3xl px-6 py-14 text-center sm:px-12 md:py-20">
            <h2 className="text-page metal-text break-words font-display font-bold uppercase">{d.headline}</h2>
            {d.subtext && <p className="mx-auto mt-4 max-w-xl text-secondary">{d.subtext}</p>}
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {d.primary && <SmartLink href={d.primary.href} className={solidCta}>{d.primary.label}</SmartLink>}
              {d.secondary && <SmartLink href={d.secondary.href} className={ghostCta}>{d.secondary.label}</SmartLink>}
            </div>
          </Reveal>
        </Shell>
      );
    }
    case "contact_form": {
      const p = schemas.contact_form.safeParse(raw);
      if (!p.success) return null;
      const d = p.data;
      return (
        <Shell id={id} index={index} title={d.title}>
          <div className={d.email || d.links.length ? "grid gap-10 md:grid-cols-[1fr_2fr]" : "max-w-3xl"}>
            <div className="space-y-2">
              {d.email && <SmartLink href={`mailto:${d.email}`} className="inline-flex min-h-11 items-center break-all underline">{d.email}</SmartLink>}
              {d.links.map((l) => <p key={l.label}><SmartLink href={l.url} className="inline-flex min-h-11 items-center underline">{l.label}</SmartLink></p>)}
            </div>
            <ContactForm showBudget={d.show_budget} showTimeline={d.show_timeline} />
          </div>
        </Shell>
      );
    }
  }
}

const ANCHORS: Partial<Record<BlockType, string>> = { bento_projects: "work", contact_form: "contact" };

export function DynamicSectionRenderer({ sections }: { sections: Pick<Section, "id" | "block_type" | "content_data">[] }) {
  return sections.map((s, index) => {
    if (!isBlockType(s.block_type)) return null;
    const anchor = ANCHORS[s.block_type];
    const first = sections.findIndex((o) => o.block_type === s.block_type) === index;
    return <Block key={s.id} type={s.block_type} raw={s.content_data} index={index} id={anchor && first ? anchor : undefined} />;
  });
}
