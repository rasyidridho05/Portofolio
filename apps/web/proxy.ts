import { next } from "@vercel/functions";

interface EdgeMeta {
  found: boolean;
  title: string;
  description: string;
  canonical_url: string;
  og_image_url: string;
  og_type: string;
  noindex: boolean;
  json_ld: unknown[];
}

const SKIP_PREFIXES = ["/admin", "/login", "/api", "/assets", "/favicon"];
const STATIC_EXT = /\.(?:js|mjs|css|map|png|jpe?g|webp|svg|ico|woff2?|ttf|eot|json|txt|xml|pdf|mp4|webm)$/i;

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function safeJsonLd(items: unknown[]): string {
  return JSON.stringify(items).replace(/</g, "\\u003c");
}

function shouldInjectSeo(pathname: string): boolean {
  if (pathname === "/") return true;
  if (SKIP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return false;
  }
  if (STATIC_EXT.test(pathname)) return false;
  const parts = pathname.slice(1).replace(/\/$/, "").split("/");
  return parts.length === 1 || (parts.length === 2 && parts[0] === "projects");
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json, application/xml, text/plain" },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function proxyTextFile(
  apiOrigin: string,
  path: "/sitemap.xml" | "/robots.txt",
  timeoutMs: number,
  fallbackBody: string,
  contentType: string,
): Promise<Response> {
  try {
    const upstream = await fetchWithTimeout(`${apiOrigin}${path}`, timeoutMs);
    if (upstream.ok) {
      const body = await upstream.text();
      return new Response(body, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=3600",
        },
      });
    }
  } catch {
    // Graceful fallback di bawah jika backend sedang cold start / timeout.
  }
  return new Response(fallbackBody, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=60",
    },
  });
}

function injectMetaIntoHtml(html: string, meta: EdgeMeta): string {
  const robots = meta.noindex ? "noindex, nofollow" : "index, follow";
  const twitterCard = meta.og_image_url ? "summary_large_image" : "summary";
  const injectedHead = [
    `<meta name="robots" content="${escapeAttr(robots)}" />`,
    `<link rel="canonical" href="${escapeAttr(meta.canonical_url)}" />`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `<meta property="og:type" content="${escapeAttr(meta.og_type || "website")}" />`,
    `<meta property="og:url" content="${escapeAttr(meta.canonical_url)}" />`,
    meta.og_image_url
      ? `<meta property="og:image" content="${escapeAttr(meta.og_image_url)}" />`
      : "",
    `<meta name="twitter:card" content="${twitterCard}" />`,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    meta.og_image_url
      ? `<meta name="twitter:image" content="${escapeAttr(meta.og_image_url)}" />`
      : "",
    Array.isArray(meta.json_ld) && meta.json_ld.length > 0
      ? `<script id="jsonld" type="application/ld+json">${safeJsonLd(meta.json_ld)}</script>`
      : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  let output = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeText(meta.title)}</title>`);
  output = output.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeAttr(meta.description)}" />`,
  );
  return output.replace(/<\/head>/i, `    ${injectedHead}\n  </head>`);
}

export default async function proxy(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const apiOrigin = (env.API_ORIGIN ?? env.VITE_API_BASE_URL ?? "").trim().replace(/\/$/, "");
  const timeoutMs = Math.max(500, Math.min(8000, Number(env.META_TIMEOUT_MS ?? "2500") || 2500));

  // Cegah loop saat proxy mengambil /index.html statis.
  if (request.headers.get("x-seo-bypass") === "1") {
    return next();
  }

  // Proxy bersih untuk /robots.txt dan /sitemap.xml di root domain frontend.
  if (request.method === "GET" || request.method === "HEAD") {
    if (pathname === "/robots.txt" && apiOrigin) {
      return proxyTextFile(
        apiOrigin,
        "/robots.txt",
        timeoutMs,
        `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\nDisallow: /api\n\nSitemap: ${url.origin}/sitemap.xml\n`,
        "text/plain; charset=utf-8",
      );
    }
    if (pathname === "/sitemap.xml" && apiOrigin) {
      return proxyTextFile(
        apiOrigin,
        "/sitemap.xml",
        timeoutMs,
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${escapeText(url.origin)}/</loc></url>\n</urlset>\n`,
        "application/xml; charset=utf-8",
      );
    }
  }

  if (request.method !== "GET" || !shouldInjectSeo(pathname) || !apiOrigin) {
    return next();
  }
  const accept = request.headers.get("Accept") ?? "";
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) {
    return next();
  }

  try {
    const [htmlRes, metaRes] = await Promise.all([
      fetch(new URL("/index.html", url.origin), {
        headers: { "x-seo-bypass": "1", Accept: "text/html" },
      }),
      fetchWithTimeout(`${apiOrigin}/api/v1/public/meta?path=${encodeURIComponent(pathname)}`, timeoutMs),
    ]);
    if (!htmlRes.ok || !metaRes.ok) return next();

    const payload = (await metaRes.json()) as { data?: EdgeMeta };
    if (!payload.data) return next();

    const html = await htmlRes.text();
    const injected = injectMetaIntoHtml(html, payload.data);
    return new Response(injected, {
      status: payload.data.found ? 200 : 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=0, s-maxage=120, stale-while-revalidate=600",
      },
    });
  } catch {
    // Graceful fallback ke index.html bawaan SPA tanpa error 500.
    return next();
  }
}
