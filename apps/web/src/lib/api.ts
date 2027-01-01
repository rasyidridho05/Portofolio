/** Tipe ini mengikuti DTO di apps/api (`models.rs`, `routes/*`). */
export type ContentStatus = "draft" | "published" | "archived";
export type BentoSize = "small" | "medium" | "large";
export type Content = Record<string, unknown>;

export interface SeoMeta {
  title?: string;
  description?: string;
  og_image_url?: string;
  canonical_url?: string;
  noindex?: boolean;
}
export interface SocialLink { label: string; url: string }
export interface Settings {
  brand_name: string;
  availability_text: string;
  public_email: string | null;
  social_links: SocialLink[];
  footer_note: string | null;
  default_og_image_url: string | null;
}
export interface NavItem { title: string; slug: string }
export interface Bootstrap { settings: Settings | null; nav: NavItem[]; footer: NavItem[] }
export interface Page {
  id: string;
  title: string;
  slug: string;
  status: ContentStatus;
  is_system_page: boolean;
  show_in_nav: boolean;
  show_in_footer: boolean;
  nav_order: number;
  seo_meta: SeoMeta;
  updated_at: string;
}
export interface Section {
  id: string;
  page_id: string;
  block_type: string;
  label: string;
  sort_order: number;
  is_visible: boolean;
  is_locked: boolean;
  content_data: Content;
}
export type PageWithSections = Page & { sections: Section[] };
export interface CaseBlock { block_type: string; content_data: Content }
export interface Project {
  id: string;
  title: string;
  slug: string;
  summary: string;
  category: string;
  role: string;
  year: number;
  tech_stack: string[];
  bento_span: BentoSize;
  is_featured: boolean;
  featured_order: number;
  thumbnail_id: string | null;
  thumbnail_url: string | null;
  thumbnail_alt: string | null;
  live_url: string | null;
  repo_url: string | null;
  case_study_blocks: CaseBlock[];
  seo_meta: SeoMeta;
  status: ContentStatus;
  updated_at: string;
}

export interface MediaAsset {
  id: string;
  object_key: string;
  public_url: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  alt_text: string;
  created_at: string;
}

export interface MediaUsage {
  kind: string;
  id: string | null;
  title: string;
  field: string;
}

export interface PresignResponse {
  upload_url: string;
  method: "PUT";
  headers: Record<string, string>;
  object_key: string;
  public_url: string;
  expires_in: number;
  max_bytes: number;
}

const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

interface Options {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  cache?: RequestCache;
}

export async function request<T>(path: string, { method = "GET", body, signal, cache }: Options = {}): Promise<T> {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    signal,
    cache,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as
    | { data?: T; error?: { code: string; message: string; details?: unknown } }
    | null;
  if (!res.ok || !json || json.data === undefined) {
    throw new ApiError(
      res.status,
      json?.error?.code ?? "unknown",
      json?.error?.message ?? `Permintaan gagal (${res.status})`,
      json?.error?.details,
    );
  }
  return json.data;
}

/** Upload langsung dari browser ke presigned PUT URL R2 dengan laporan progres 0-100%. */
export function uploadToPresignedUrl(
  presign: PresignResponse,
  file: File,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(presign.method, presign.upload_url, true);
    for (const [key, value] of Object.entries(presign.headers)) {
      xhr.setRequestHeader(key, value);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload ke R2 gagal (HTTP ${xhr.status}). Periksa CORS bucket R2.`));
      }
    };
    xhr.onerror = () => reject(new Error("Upload ke R2 gagal (jaringan atau CORS diblokir)."));
    xhr.send(file);
  });
}
