/// <reference types="@cloudflare/workers-types" />

interface Env {
  /** Origin backend Rust API tanpa garis miring di akhir, mis. https://api.domainkamu.dev */
  API_ORIGIN?: string;
  /** Timeout fetch metadata dalam milidetik (default 2500ms). */
  META_TIMEOUT_MS?: string;
  ASSETS: Fetcher;
}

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
  // Hanya pola publik: /$slug atau /projects/$projectSlug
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
  request: Request,
  apiOrigin: string,
  path: "/sitemap.xml" | "/robots.txt",
  timeoutMs: number,
  fallbackBody: string,
  contentType: string,
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(new URL(path, request.url).toString(), { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const upstream = await fetchWithTimeout(`${apiOrigin}${path}`, timeoutMs);
    if (upstream.ok) {
      const body = await upstream.text();
      const res = new Response(body, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=3600",
        },
      });
      await cache.put(cacheKey, res.clone());
      return res;
    }
  } catch {
    // Graceful fallback di bawah jika backend cold-start / timeout.
  }

  return new Response(fallbackBody, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=60",
    },
  });
}

async function fetchEdgeMeta(
  request: Request,
  apiOrigin: string,
  pathname: string,
  timeoutMs: number,
  ctx: EventContext<Env, string, Record<string, unknown>>,
): Promise<EdgeMeta | null> {
  const cache = caches.default;
  const cacheUrl = new URL(`/__edge_meta${pathname}`, request.url);
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });

  const cached = await cache.match(cacheKey);
  if (cached) {
    try {
      return (await cached.json()) as EdgeMeta;
    } catch {
      // Abaikan cache rusak.
    }
  }

  try {
    const endpoint = `${apiOrigin}/api/v1/public/meta?path=${encodeURIComponent(pathname)}`;
    const res = await fetchWithTimeout(endpoint, timeoutMs);
    if (!res.ok) return null;
    const payload = (await res.json()) as { data?: EdgeMeta };
    if (!payload.data) return null;

    const toCache = new Response(JSON.stringify(payload.data), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
      },
    });
    ctx.waitUntil(cache.put(cacheKey, toCache));
    return payload.data;
  } catch {
    return null;
  }
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  const pathname = url.pathname;
  const apiOrigin = (env.API_ORIGIN ?? "").trim().replace(/\/$/, "");
  const timeoutMs = Math.max(500, Math.min(8000, Number(env.META_TIMEOUT_MS ?? "2500") || 2500));

  // Proxy bersih untuk /sitemap.xml dan /robots.txt di root domain frontend.
  if (request.method === "GET" || request.method === "HEAD") {
    if (pathname === "/robots.txt" && apiOrigin) {
      return proxyTextFile(
        request,
        apiOrigin,
        "/robots.txt",
        timeoutMs,
        `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\nDisallow: /api\n\nSitemap: ${url.origin}/sitemap.xml\n`,
        "text/plain; charset=utf-8",
      );
    }
    if (pathname === "/sitemap.xml" && apiOrigin) {
      return proxyTextFile(
        request,
        apiOrigin,
        "/sitemap.xml",
        timeoutMs,
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${escapeText(url.origin)}/</loc></url>\n</urlset>\n`,
        "application/xml; charset=utf-8",
      );
    }
  }

  // Hanya cegat permintaan GET HTML pada rute publik.
  if (request.method !== "GET" || !shouldInjectSeo(pathname) || !apiOrigin) {
    return context.next();
  }
  const accept = request.headers.get("Accept") ?? "";
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) {
    return context.next();
  }

  // Ambil index.html SPA (fallback aman bila path dinamis belum menjadi file statis).
  let response = await context.next();
  const contentType = response.headers.get("Content-Type") ?? "";
  if (response.status === 404 || !contentType.includes("text/html")) {
    response = await env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
  }

  const meta = await fetchEdgeMeta(request, apiOrigin, pathname, timeoutMs, context);
  if (!meta) {
    // Graceful fallback ke index.html bawaan SPA tanpa error 500.
    return response;
  }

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

  const rewriter = new HTMLRewriter()
    .on("title", {
      element(el) {
        el.setInnerContent(meta.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on("head", {
      element(el) {
        el.append(`\n    ${injectedHead}\n  `, { html: true });
      },
    });

  const rewritten = rewriter.transform(response);
  const headers = new Headers(rewritten.headers);
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return new Response(rewritten.body, {
    status: meta.found ? 200 : 404,
    headers,
  });
};
