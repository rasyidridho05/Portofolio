import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ApiError, type Section } from "../lib/api";
import { bootstrapQuery, pageQuery, projectQuery } from "../lib/queries";
import { breadcrumbs, personAndSite, SeoHead } from "../lib/seo";
import { DynamicSectionRenderer } from "../components/public/DynamicSectionRenderer";
import { HeroSection } from "../components/public/HeroSection";
import { ghostCta, SmartLink, solidCta } from "../components/public/SmartLink";

const wrap = "mx-auto w-full max-w-7xl px-5 sm:px-8";

function Status({ error }: { error: Error | null }) {
  if (error instanceof ApiError && error.status === 404) return <NotFoundView />;
  return (
    <div className={`${wrap} min-h-svh pt-40`} role="status">
      {error ? (
        <>
          <h1 className="text-section font-display font-semibold">Konten gagal dimuat</h1>
          <p className="mt-3 text-secondary">{error.message}</p>
        </>
      ) : (
        <p className="eyebrow">Memuat…</p>
      )}
    </div>
  );
}

export function NotFoundView() {
  return (
    <div className={`${wrap} flex min-h-svh flex-col justify-center`}>
      <SeoHead title="Halaman tidak ditemukan" noindex />
      <p className="eyebrow">Error 404</p>
      <h1 className="text-hero mt-4 font-display font-bold uppercase">Lost in the void.</h1>
      <p className="mt-6 text-secondary">Halaman yang kamu cari tidak ada atau belum diterbitkan.</p>
      <div className="mt-8"><Link to="/" className={solidCta}>Kembali ke beranda</Link></div>
    </div>
  );
}

export function HomeView() {
  const page = useQuery(pageQuery("home"));
  const settings = useQuery(bootstrapQuery).data?.settings;
  return (
    <>
      <SeoHead
        title={settings?.brand_name ?? "Muhammad Rasyid Ridho"}
        description="Portfolio UI/UX Designer & Front-End Developer berbasis di Indonesia."
        meta={page.data?.seo_meta}
        settings={settings}
        jsonLd={personAndSite(settings)}
      />
      {/* Hero tidak menunggu API. */}
      <HeroSection />
      {page.data ? <DynamicSectionRenderer sections={page.data.sections} /> : (
        <p className={`${wrap} pb-16 eyebrow`} role="status">{page.isError ? "Konten lain gagal dimuat." : "Memuat…"}</p>
      )}
    </>
  );
}

export function DynamicPageView({ slug }: { slug: string }) {
  const page = useQuery(pageQuery(slug));
  const settings = useQuery(bootstrapQuery).data?.settings;
  if (!page.data) return <Status error={page.error} />;
  const { title, seo_meta, sections } = page.data;
  return (
    <>
      <SeoHead
        title={title}
        meta={seo_meta}
        settings={settings}
        jsonLd={[
          { "@context": "https://schema.org", "@type": "WebPage", name: title, url: `${window.location.origin}/${slug}` },
          breadcrumbs([["Home", "/"], [title, `/${slug}`]]),
        ]}
      />
      <header className={`${wrap} pb-12 pt-36`}>
        <h1 className="text-page break-words font-display font-bold uppercase">{title}</h1>
      </header>
      <DynamicSectionRenderer sections={sections} />
    </>
  );
}

export function ProjectView({ slug }: { slug: string }) {
  const project = useQuery(projectQuery(slug));
  const settings = useQuery(bootstrapQuery).data?.settings;
  if (!project.data) return <Status error={project.error} />;
  const p = project.data;
  const path = `/projects/${p.slug}`;
  const blocks: Section[] = p.case_study_blocks.map((b, i) => ({
    ...b, id: `${p.id}-${i}`, page_id: p.id, label: "", sort_order: i, is_visible: true, is_locked: false,
  }));
  return (
    <article>
      <SeoHead
        title={p.title}
        description={p.summary}
        meta={p.seo_meta}
        settings={settings}
        image={p.thumbnail_url}
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": p.repo_url ? "SoftwareSourceCode" : "CreativeWork",
            name: p.title,
            url: window.location.origin + path,
            ...(p.summary && { description: p.summary }),
            ...(p.repo_url && { codeRepository: p.repo_url }),
            ...(p.year > 0 && { dateCreated: String(p.year) }),
            author: { "@type": "Person", name: settings?.brand_name ?? "Muhammad Rasyid Ridho" },
          },
          breadcrumbs([["Home", "/"], ["Projects", "/projects"], [p.title, path]]),
        ]}
      />
      <header className={`${wrap} pb-12 pt-32`}>
        <SmartLink href="/projects" className="eyebrow inline-flex min-h-11 items-center">← Projects</SmartLink>
        <h1 className="text-page mt-4 break-words font-display font-bold uppercase">{p.title}</h1>
        {p.summary && <p className="mt-6 max-w-2xl text-lg text-secondary">{p.summary}</p>}
        <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-4">
          {[["Role", p.role], ["Year", p.year > 0 ? String(p.year) : ""], ["Category", p.category], ["Tech", p.tech_stack.join(", ")]]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}><dt className="eyebrow">{k}</dt><dd>{v}</dd></div>
            ))}
        </dl>
        <div className="mt-8 flex flex-wrap gap-3">
          {p.live_url && <SmartLink href={p.live_url} className={solidCta}>Live</SmartLink>}
          {p.repo_url && <SmartLink href={p.repo_url} className={ghostCta}>Repository</SmartLink>}
        </div>
        {p.thumbnail_url && <img src={p.thumbnail_url} alt={p.thumbnail_alt ?? ""} className="mt-12 w-full rounded-md border border-hairline" />}
      </header>
      <DynamicSectionRenderer sections={blocks} />
    </article>
  );
}
