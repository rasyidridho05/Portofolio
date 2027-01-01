import { useEffect } from "react";
import type { SeoMeta, Settings } from "./api";

interface Props {
  title: string;
  description?: string;
  meta?: SeoMeta;
  settings?: Settings | null;
  image?: string | null;
  noindex?: boolean;
  jsonLd?: object[];
}

function upsert(selector: string, create: () => HTMLElement, attr: string, value: string) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!value) return el?.remove();
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}

function metaTag(kind: "name" | "property", key: string, value: string) {
  upsert(
    `meta[${kind}="${key}"]`,
    () => {
      const el = document.createElement("meta");
      el.setAttribute(kind, key);
      return el;
    },
    "content",
    value,
  );
}

export function SeoHead({ title, description, meta, settings, image, noindex, jsonLd }: Props) {
  const brand = settings?.brand_name ?? "Muhammad Rasyid Ridho";
  const fullTitle = meta?.title || (title === brand ? brand : `${title} — ${brand}`);
  const desc = meta?.description || description || settings?.availability_text || "";
  const og = meta?.og_image_url || image || settings?.default_og_image_url || "";
  const canonical = meta?.canonical_url || window.location.origin + window.location.pathname;
  const robots = noindex || meta?.noindex ? "noindex, nofollow" : "index, follow";
  const ld = JSON.stringify(jsonLd ?? []);

  useEffect(() => {
    document.title = fullTitle;
    metaTag("name", "description", desc);
    metaTag("name", "robots", robots);
    metaTag("property", "og:title", fullTitle);
    metaTag("property", "og:description", desc);
    metaTag("property", "og:url", canonical);
    metaTag("property", "og:type", "website");
    metaTag("property", "og:image", og);
    metaTag("name", "twitter:card", og ? "summary_large_image" : "summary");
    metaTag("name", "twitter:title", fullTitle);
    metaTag("name", "twitter:description", desc);
    metaTag("name", "twitter:image", og);
    upsert('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }), "href", canonical);

    document.getElementById("jsonld")?.remove();
    if (ld !== "[]") {
      const script = Object.assign(document.createElement("script"), { id: "jsonld", type: "application/ld+json" });
      script.textContent = ld; // textContent: isi tidak pernah diparse sebagai HTML.
      document.head.appendChild(script);
    }
  }, [fullTitle, desc, robots, canonical, og, ld]);

  return null;
}

const abs = (path: string) => window.location.origin + path;

export const breadcrumbs = (items: [name: string, path: string][]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })),
});

export const personAndSite = (settings?: Settings | null) => {
  const name = settings?.brand_name ?? "Muhammad Rasyid Ridho";
  return [
    {
      "@context": "https://schema.org",
      "@type": "Person",
      name,
      url: abs("/"),
      jobTitle: "UI/UX Designer & Front-End Developer",
      sameAs: settings?.social_links.map((l) => l.url) ?? [],
    },
    { "@context": "https://schema.org", "@type": "WebSite", name, url: abs("/") },
  ];
};
