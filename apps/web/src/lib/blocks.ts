/** Skema blok. Harus sinkron dengan apps/api/src/content.rs. */
import { z } from "zod";
import type { Content } from "./api";

const url = z
  .string()
  .refine((v) => v === "" || /^(#|\/(?!\/)|https?:\/\/|mailto:)/i.test(v), "Gunakan https://, mailto:, /path atau #anchor");
const required = z.string().trim().min(1, "Wajib diisi");
const text = z.string().default("");
const list = <T extends z.ZodType>(item: T) => z.array(item).default([]);
const cta = z.strictObject({ label: required, href: url.min(1, "Wajib diisi") }).optional();

export const schemas = {
  rich_text: z.strictObject({ heading: text, subheading: text, markdown: text, cta }),
  bento_projects: z.strictObject({
    title: required,
    mode: z.enum(["featured", "manual_ids", "all"]).default("all"),
    project_ids: list(z.string()),
    category: text,
    limit: z.number().int().min(1).max(50).optional(),
    show_filter: z.boolean().default(false),
  }),
  capabilities_grid: z.strictObject({
    title: required,
    items: list(z.strictObject({ icon: text, title: required, description: text, tags: list(z.string()) })),
  }),
  experience_timeline: z.strictObject({
    title: required,
    items: list(z.strictObject({ period: text, role: text, organization: required, summary: text, url: url.default("") })),
  }),
  stats_row: z.strictObject({
    title: text,
    items: z.array(z.strictObject({ label: required, value: required, suffix: text })).min(2, "Minimal 2").max(4, "Maksimal 4"),
  }),
  tech_cert_grid: z.strictObject({
    title: required,
    groups: list(z.strictObject({ name: required, items: list(z.string()) })),
    certifications: list(
      z.strictObject({ name: required, issuer: text, year: z.number().int().min(1990).max(2100).optional(), url: url.default("") }),
    ),
  }),
  media_showcase: z.strictObject({
    title: text,
    layout: z.enum(["full", "two_col", "slider"]).default("full"),
    items: list(z.strictObject({ url: url.min(1, "Wajib diisi"), alt: required, caption: text })),
  }),
  faq_accordion: z.strictObject({ title: required, items: list(z.strictObject({ question: required, answer: required })) }),
  cta_banner: z.strictObject({ headline: required, subtext: text, primary: cta, secondary: cta }),
  contact_form: z.strictObject({
    title: required,
    email: text,
    links: list(z.strictObject({ label: required, url })),
    show_budget: z.boolean().default(false),
    show_timeline: z.boolean().default(false),
  }),
};

export type BlockType = keyof typeof schemas;
export type BlockData<T extends BlockType> = z.infer<(typeof schemas)[T]>;
export const isBlockType = (value: string): value is BlockType => value in schemas;

export type Field =
  | { kind: "text" | "textarea" | "number" | "switch" | "tags" | "projects"; name: string; label: string }
  | { kind: "media"; name: string; label: string; altField?: string; idField?: string }
  | { kind: "select"; name: string; label: string; options: readonly string[] }
  | { kind: "group"; name: string; label: string; fields: Field[] }
  | { kind: "list"; name: string; label: string; fields: Field[]; empty: Content };

const t = (name: string, label: string): Field => ({ kind: "text", name, label });
const area = (name: string, label: string): Field => ({ kind: "textarea", name, label });
const tags = (name: string, label: string): Field => ({ kind: "tags", name, label });
const toggle = (name: string, label: string): Field => ({ kind: "switch", name, label });
const button = (name: string, label: string): Field => ({ kind: "group", name, label, fields: [t("label", "Teks tombol"), t("href", "Tautan")] });

interface BlockDef { label: string; description: string; defaults: Content; fields: Field[] }

export const BLOCKS: Record<BlockType, BlockDef> = {
  rich_text: {
    label: "Rich Text",
    description: "Judul, paragraf Markdown, dan tombol opsional",
    defaults: { heading: "Judul baru", subheading: "", markdown: "Tulis cerita di sini." },
    fields: [t("heading", "Heading"), t("subheading", "Subheading"), area("markdown", "Markdown"), button("cta", "Tombol (opsional)")],
  },
  bento_projects: {
    label: "Bento Projects",
    description: "Grid asimetris studi kasus",
    defaults: { title: "Selected Works", mode: "featured", project_ids: [], category: "", limit: 8, show_filter: false },
    fields: [
      t("title", "Judul"),
      { kind: "select", name: "mode", label: "Mode", options: ["featured", "all", "manual_ids"] },
      { kind: "projects", name: "project_ids", label: "Proyek (mode manual_ids)" },
      { kind: "select", name: "category", label: "Kategori", options: ["", "Web", "Mobile", "UI/UX", "AI & IoT"] },
      { kind: "number", name: "limit", label: "Batas jumlah" },
      toggle("show_filter", "Tampilkan filter kategori"),
    ],
  },
  capabilities_grid: {
    label: "Capabilities",
    description: "Kartu layanan dengan ikon dan tag",
    defaults: { title: "Capabilities", items: [{ icon: "code", title: "Layanan baru", description: "", tags: [] }] },
    fields: [
      t("title", "Judul"),
      { kind: "list", name: "items", label: "Kartu", empty: { icon: "code", title: "", description: "", tags: [] }, fields: [
        { kind: "select", name: "icon", label: "Ikon", options: ["code", "pen-tool", "database", "smartphone", "cpu", "layers"] },
        t("title", "Judul"), area("description", "Deskripsi"), tags("tags", "Tag (pisahkan koma)"),
      ] },
    ],
  },
  experience_timeline: {
    label: "Experience Timeline",
    description: "Riwayat kerja dan organisasi",
    defaults: { title: "Experience", items: [{ period: "", role: "", organization: "Organisasi", summary: "", url: "" }] },
    fields: [
      t("title", "Judul"),
      { kind: "list", name: "items", label: "Pengalaman", empty: { period: "", role: "", organization: "", summary: "", url: "" }, fields: [
        t("period", "Periode"), t("role", "Peran"), t("organization", "Organisasi"), area("summary", "Ringkasan"), t("url", "Tautan"),
      ] },
    ],
  },
  stats_row: {
    label: "Stats Row",
    description: "2–4 metrik besar",
    defaults: { title: "", items: [{ label: "Proyek", value: "8", suffix: "" }, { label: "Sertifikasi", value: "3", suffix: "" }] },
    fields: [
      t("title", "Judul (opsional)"),
      { kind: "list", name: "items", label: "Metrik", empty: { label: "", value: "", suffix: "" }, fields: [t("label", "Label"), t("value", "Angka"), t("suffix", "Suffix")] },
    ],
  },
  tech_cert_grid: {
    label: "Tech & Certifications",
    description: "Grup tech stack dan sertifikasi",
    defaults: { title: "Stack & Certifications", groups: [], certifications: [] },
    fields: [
      t("title", "Judul"),
      { kind: "list", name: "groups", label: "Grup", empty: { name: "", items: [] }, fields: [t("name", "Nama grup"), tags("items", "Item (pisahkan koma)")] },
      { kind: "list", name: "certifications", label: "Sertifikasi", empty: { name: "", issuer: "", url: "" }, fields: [
        t("name", "Nama"), t("issuer", "Penerbit"), { kind: "number", name: "year", label: "Tahun" }, t("url", "URL kredensial"),
      ] },
    ],
  },
  media_showcase: {
    label: "Media Showcase",
    description: "Galeri gambar atau video",
    defaults: { title: "Galeri", layout: "two_col", items: [] },
    fields: [
      t("title", "Judul"),
      { kind: "select", name: "layout", label: "Layout", options: ["full", "two_col", "slider"] },
      {
        kind: "list",
        name: "items",
        label: "Media",
        empty: { url: "", alt: "", caption: "" },
        fields: [
          { kind: "media", name: "url", label: "Gambar / URL Media", altField: "alt" },
          t("alt", "Alt text"),
          t("caption", "Caption"),
        ],
      },
    ],
  },
  faq_accordion: {
    label: "FAQ",
    description: "Tanya-jawab interaktif",
    defaults: { title: "FAQ", items: [{ question: "Pertanyaan?", answer: "Jawaban." }] },
    fields: [
      t("title", "Judul"),
      { kind: "list", name: "items", label: "Tanya-jawab", empty: { question: "", answer: "" }, fields: [t("question", "Pertanyaan"), area("answer", "Jawaban")] },
    ],
  },
  cta_banner: {
    label: "CTA Banner",
    description: "Headline besar dengan dua tombol",
    defaults: { headline: "Let’s build something sharp.", subtext: "" },
    fields: [t("headline", "Headline"), area("subtext", "Subteks"), button("primary", "Tombol utama"), button("secondary", "Tombol kedua")],
  },
  contact_form: {
    label: "Contact Form",
    description: "Form kontak anti-spam",
    defaults: { title: "Contact", email: "", links: [], show_budget: true, show_timeline: true },
    fields: [
      t("title", "Judul"), t("email", "Email langsung"),
      { kind: "list", name: "links", label: "Tautan sosial", empty: { label: "", url: "" }, fields: [t("label", "Label"), t("url", "URL")] },
      toggle("show_budget", "Field anggaran"), toggle("show_timeline", "Field timeline"),
    ],
  },
};

export const formatIssues = (error: z.ZodError): string =>
  error.issues.map((i) => `${i.path.join(" › ") || "Form"}: ${i.message}`).join("\n");
