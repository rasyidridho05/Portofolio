import { useForm } from "@tanstack/react-form";
import { Plus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { request, type CaseBlock, type Content, type Project, type SeoMeta } from "../../lib/api";
import { BLOCKS, formatIssues, isBlockType, schemas, type BlockType, type Field } from "../../lib/blocks";
import { slugify } from "../../lib/utils";
import { Button } from "../ui/button";
import { FormError, Select } from "../ui/form";
import { Modal } from "../ui/modal";
import { Tabs } from "../ui/tabs";
import { FieldEditor, ItemControls, move } from "./FieldEditor";
import { SeoFields } from "./SeoFields";
import { STATUSES, useAdminMutation } from "./hooks";

const FIELDS: Field[] = [
  { kind: "text", name: "title", label: "Judul" },
  { kind: "text", name: "slug", label: "Slug" },
  { kind: "textarea", name: "summary", label: "Ringkasan" },
  { kind: "select", name: "category", label: "Kategori", options: ["", "Web", "Mobile", "UI/UX", "AI & IoT"] },
  { kind: "text", name: "role", label: "Peran" },
  { kind: "number", name: "year", label: "Tahun" },
  { kind: "tags", name: "tech_stack", label: "Tech stack (pisahkan koma)" },
  { kind: "select", name: "bento_span", label: "Ukuran bento", options: ["small", "medium", "large"] },
  { kind: "switch", name: "is_featured", label: "Featured (tampil di beranda)" },
  { kind: "number", name: "featured_order", label: "Urutan featured" },
  { kind: "text", name: "live_url", label: "Live URL" },
  { kind: "text", name: "repo_url", label: "Repository URL" },
  { kind: "media", name: "thumbnail_url", label: "Thumbnail", altField: "thumbnail_alt", idField: "thumbnail_id" },
  { kind: "text", name: "thumbnail_alt", label: "Alt text thumbnail" },
  { kind: "select", name: "status", label: "Status", options: STATUSES },
];

const schema = z
  .object({
    title: z.string().trim().min(1, "Judul wajib diisi").max(120),
    slug: z.string().max(64).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug: huruf kecil, angka, tanda hubung"),
    year: z.number().int().refine((y) => y === 0 || (y >= 2000 && y <= 2100), "Tahun 2000–2100"),
    thumbnail_url: z.string(),
    thumbnail_alt: z.string(),
  })
  .refine((v) => !v.thumbnail_url || v.thumbnail_alt.trim(), "Alt text thumbnail wajib diisi");

function initial(p?: Project): Content {
  return {
    title: p?.title ?? "", slug: p?.slug ?? "", summary: p?.summary ?? "", category: p?.category ?? "", role: p?.role ?? "",
    year: p?.year || undefined, tech_stack: p?.tech_stack ?? [], bento_span: p?.bento_span ?? "medium",
    is_featured: p?.is_featured ?? false, featured_order: p?.featured_order ?? 100, live_url: p?.live_url ?? "",
    repo_url: p?.repo_url ?? "", thumbnail_id: p?.thumbnail_id ?? null, thumbnail_url: p?.thumbnail_url ?? "", thumbnail_alt: p?.thumbnail_alt ?? "", status: p?.status ?? "draft",
  };
}

function CaseStudy({ blocks, onChange }: { blocks: CaseBlock[]; onChange: (b: CaseBlock[]) => void }) {
  const [type, setType] = useState<BlockType>("rich_text");
  return (
    <>
      {blocks.map((block, i) => {
        if (!isBlockType(block.block_type)) return null;
        const def = BLOCKS[block.block_type];
        return (
          <div key={i} className="rounded-sm border border-hairline p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">{def.label}</p>
              <ItemControls index={i} count={blocks.length} onMove={(to) => onChange(move(blocks, i, to))} onRemove={() => onChange(blocks.filter((_, j) => j !== i))} />
            </div>
            <FieldEditor fields={def.fields} value={block.content_data} onChange={(content_data) => onChange(blocks.map((b, j) => (j === i ? { ...b, content_data } : b)))} />
          </div>
        );
      })}
      <div className="flex gap-2">
        <Select aria-label="Jenis blok" value={type} onChange={(e) => setType(e.target.value as BlockType)}>
          {(Object.keys(BLOCKS) as BlockType[]).map((t) => <option key={t} value={t}>{BLOCKS[t].label}</option>)}
        </Select>
        <Button variant="outline" onClick={() => onChange([...blocks, { block_type: type, content_data: structuredClone(BLOCKS[type].defaults) }])}><Plus className="size-4" /> Tambah</Button>
      </div>
    </>
  );
}

export function ProjectForm({ project, onClose }: { project?: Project; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const save = useAdminMutation(
    (body: object) => request(project ? `/admin/projects/${project.id}` : "/admin/projects", { method: project ? "PATCH" : "POST", body }),
    project ? "Proyek diperbarui" : "Proyek dibuat",
  );
  const form = useForm({
    defaultValues: { detail: initial(project), blocks: project?.case_study_blocks ?? [], seo: (project?.seo_meta ?? {}) as SeoMeta },
    onSubmit: async ({ value }) => {
      const detail = { ...value.detail, year: value.detail.year ?? 0, featured_order: value.detail.featured_order ?? 100 };
      const checked = schema.safeParse(detail);
      if (!checked.success) return setError(formatIssues(checked.error));
      const blocks: CaseBlock[] = [];
      for (const [i, block] of value.blocks.entries()) {
        if (!isBlockType(block.block_type)) continue;
        const parsed = schemas[block.block_type].safeParse(block.content_data);
        if (!parsed.success) return setError(`Case study blok ${i + 1}:\n${formatIssues(parsed.error)}`);
        blocks.push({ block_type: block.block_type, content_data: parsed.data });
      }
      setError(null);
      await save.mutateAsync({ ...detail, case_study_blocks: blocks, seo_meta: value.seo }).then(onClose, (e: Error) => setError(e.message));
    },
  });

  return (
    <Modal open onClose={onClose} side="right" title={project ? `Edit: ${project.title}` : "Proyek Baru"}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Subscribe selector={(s) => s.values}>
          {({ detail, blocks, seo }) => (
            <Tabs
              tabs={[
                {
                  id: "detail",
                  label: "Detail",
                  content: (
                    <FieldEditor
                      fields={FIELDS}
                      value={detail}
                      onChange={(next) => {
                        // Slug mengikuti judul selama belum diubah manual.
                        const auto = !project && detail.slug === slugify(String(detail.title));
                        form.setFieldValue("detail", auto && next.title !== detail.title ? { ...next, slug: slugify(String(next.title)) } : next);
                      }}
                    />
                  ),
                },
                { id: "case", label: "Case Study", content: <CaseStudy blocks={blocks} onChange={(b) => form.setFieldValue("blocks", b)} /> },
                { id: "seo", label: "SEO", content: <SeoFields value={seo} onChange={(v) => form.setFieldValue("seo", v)} fallbackTitle={String(detail.title)} path={`/projects/${String(detail.slug)}`} /> },
              ]}
            />
          )}
        </form.Subscribe>
        <FormError message={error} />
        <div className="flex justify-end"><Button type="submit" disabled={save.isPending}>Simpan</Button></div>
      </form>
    </Modal>
  );
}
