import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, GripVertical, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmDelete, PageHeader, QueryState, StatusBadge } from "../../../components/admin/common";
import { FieldEditor, move } from "../../../components/admin/FieldEditor";
import { pageDetailQuery, useAdminMutation } from "../../../components/admin/hooks";
import { DynamicSectionRenderer } from "../../../components/public/DynamicSectionRenderer";
import { HeroSection } from "../../../components/public/HeroSection";
import { Button } from "../../../components/ui/button";
import { FormError, Input, Labeled } from "../../../components/ui/form";
import { Modal } from "../../../components/ui/modal";
import { request, type Content, type PageWithSections, type Section } from "../../../lib/api";
import { BLOCKS, formatIssues, isBlockType, schemas, type BlockType } from "../../../lib/blocks";

export const Route = createFileRoute("/admin/pages/$pageId/builder")({ component: Builder });

function SectionEditor({ section, onClose }: { section: Section; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const save = useAdminMutation((body: object) => request(`/admin/sections/${section.id}`, { method: "PATCH", body }), "Blok disimpan");
  const type = isBlockType(section.block_type) ? section.block_type : null;
  const form = useForm({
    defaultValues: { label: section.label, content: section.content_data as Content },
    onSubmit: async ({ value }) => {
      if (!type) return;
      const checked = schemas[type].safeParse(value.content);
      if (!checked.success) return setError(formatIssues(checked.error));
      if (!value.label.trim()) return setError("Label wajib diisi");
      setError(null);
      await save.mutateAsync({ label: value.label, content_data: checked.data }).then(onClose, (e: Error) => setError(e.message));
    },
  });
  if (!type) return null;
  return (
    <Modal open onClose={onClose} side="right" title={BLOCKS[type].label}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Field name="label">
          {(field) => <Labeled label="Label (hanya di admin)"><Input value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} /></Labeled>}
        </form.Field>
        <form.Field name="content">{(field) => <FieldEditor fields={BLOCKS[type].fields} value={field.state.value} onChange={(v) => field.handleChange(v)} />}</form.Field>
        <FormError message={error} />
        <div className="flex justify-end"><Button type="submit" disabled={save.isPending}>Simpan blok</Button></div>
      </form>
    </Modal>
  );
}

interface RowProps {
  section: Section;
  index: number;
  count: number;
  onDrop: () => void;
  onMove: (to: number) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onToggle: () => void;
  onRemove: () => void;
}

function Row({ section, index, count, onDrop, onMove, onEdit, onDuplicate, onToggle, onRemove }: RowProps) {
  const drag = useDragControls();
  const name = section.label;
  return (
    <Reorder.Item value={section.id} dragListener={false} dragControls={drag} onDragEnd={onDrop} className="flex flex-wrap items-center gap-2 rounded-md border border-hairline bg-surface p-2">
      <button type="button" aria-label={`Seret ${name}`} className="flex size-10 cursor-grab touch-none items-center justify-center" onPointerDown={(e) => drag.start(e)}>
        <GripVertical aria-hidden className="size-4" />
      </button>
      <div className={`min-w-40 flex-1 ${section.is_visible ? "" : "opacity-60"}`}>
        <p className="text-sm font-medium">{name}</p>
        <p className="eyebrow">{section.block_type}{section.is_visible ? "" : " · tersembunyi"}</p>
      </div>
      <div className="flex flex-wrap">
        <Button variant="ghost" size="icon" aria-label={`Naikkan ${name}`} disabled={index === 0} onClick={() => onMove(index - 1)}><ArrowUp className="size-4" /></Button>
        <Button variant="ghost" size="icon" aria-label={`Turunkan ${name}`} disabled={index === count - 1} onClick={() => onMove(index + 1)}><ArrowDown className="size-4" /></Button>
        <Button variant="ghost" size="icon" aria-label={`Edit ${name}`} onClick={onEdit}><Pencil className="size-4" /></Button>
        <Button variant="ghost" size="icon" aria-label={`Duplikat ${name}`} onClick={onDuplicate}><Copy className="size-4" /></Button>
        <Button variant="ghost" size="icon" aria-label={`${section.is_visible ? "Sembunyikan" : "Tampilkan"} ${name}`} onClick={onToggle}>
          {section.is_visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
        </Button>
        <Button variant="ghost" size="icon" aria-label={`Hapus ${name}`} onClick={onRemove}><Trash2 className="size-4" /></Button>
      </div>
    </Reorder.Item>
  );
}

const isLocked = (s: Section) => s.is_locked || s.block_type === "hero";

function Builder() {
  const { pageId } = Route.useParams();
  const query = pageDetailQuery(pageId);
  const { data: page, error } = useQuery(query);
  const qc = useQueryClient();
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const latest = useRef<string[] | null>(null);
  const [editing, setEditing] = useState<Section | null>(null);
  const [removing, setRemoving] = useState<Section | null>(null);
  const [catalog, setCatalog] = useState(false);
  const [preview, setPreview] = useState(false);

  const create = useAdminMutation((body: object) => request<Section>("/admin/sections", { method: "POST", body }), "Blok ditambahkan");
  const patch = useAdminMutation(({ id, body }: { id: string; body: object }) => request(`/admin/sections/${id}`, { method: "PATCH", body }));
  const remove = useAdminMutation((id: string) => request(`/admin/sections/${id}`, { method: "DELETE" }), "Blok dihapus");
  const publish = useAdminMutation(() => request(`/admin/pages/${pageId}`, { method: "PATCH", body: { status: "published" } }), "Halaman diterbitkan");
  const reorder = useAdminMutation((ids: string[]) => request(`/admin/pages/${pageId}/sections/reorder`, { method: "PATCH", body: { ids } }), "Urutan disimpan");

  if (!page) return <QueryState error={error} />;

  const editable = page.sections.filter((s) => !isLocked(s));
  const ids = dragOrder ?? editable.map((s) => s.id);
  const ordered = ids.flatMap((id) => editable.filter((s) => s.id === id));

  /** Optimistic update: cache diubah dulu, dikembalikan bila server menolak. */
  const commit = async (next: string[]) => {
    latest.current = null;
    setDragOrder(null);
    if (next.join() === editable.map((s) => s.id).join()) return;
    await qc.cancelQueries({ queryKey: query.queryKey });
    const previous = qc.getQueryData<PageWithSections>(query.queryKey);
    if (previous) {
      const moved = next.flatMap((id) => previous.sections.filter((s) => s.id === id));
      qc.setQueryData<PageWithSections>(query.queryKey, { ...previous, sections: [...previous.sections.filter(isLocked), ...moved] });
    }
    reorder.mutate(next, { onError: () => qc.setQueryData(query.queryKey, previous) });
  };

  const add = (type: BlockType) => {
    setCatalog(false);
    create.mutate({ page_id: pageId, block_type: type, label: BLOCKS[type].label, content_data: BLOCKS[type].defaults });
  };

  return (
    <>
      <PageHeader title={`Builder: ${page.title}`}>
        <StatusBadge status={page.status} />
        <Button asChild variant="ghost"><Link to="/admin/pages">Kembali</Link></Button>
        <Button variant="outline" onClick={() => setPreview(true)}><Eye className="size-4" /> Preview Page</Button>
        {page.status !== "published" && (
          <Button variant="outline" disabled={publish.isPending} onClick={() => publish.mutate(undefined)}>Publish</Button>
        )}
        <Button onClick={() => setCatalog(true)}><Plus className="size-4" /> Add Block</Button>
      </PageHeader>

      <div className="mx-auto max-w-3xl space-y-2">
        {page.slug === "home" && (
          <div className="flex items-center gap-3 rounded-md border border-dashed border-metallic p-4">
            <Lock aria-hidden className="size-4 shrink-0" />
            <div>
              <p className="text-sm font-medium">Hero Section (Hardcoded System Block)</p>
              <p className="eyebrow">Terkunci · diatur di kode</p>
            </div>
          </div>
        )}
        <Reorder.Group
          axis="y"
          values={ids}
          onReorder={(next: string[]) => {
            latest.current = next;
            setDragOrder(next);
          }}
          className="space-y-2"
        >
          {ordered.map((s, i) => (
            <Row
              key={s.id}
              section={s}
              index={i}
              count={ordered.length}
              onDrop={() => latest.current && void commit(latest.current)}
              onMove={(to) => void commit(move(ids, i, to))}
              onEdit={() => setEditing(s)}
              onDuplicate={() => create.mutate({ page_id: pageId, block_type: s.block_type, label: `${s.label} (copy)`.slice(0, 120), content_data: s.content_data, is_visible: s.is_visible })}
              onToggle={() => patch.mutate({ id: s.id, body: { is_visible: !s.is_visible } })}
              onRemove={() => setRemoving(s)}
            />
          ))}
        </Reorder.Group>
        {ordered.length === 0 && <p className="text-secondary">Belum ada blok. Klik “Add Block”.</p>}
      </div>

      <Modal open={catalog} onClose={() => setCatalog(false)} title="Tambah Blok">
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(BLOCKS) as BlockType[]).map((type) => (
            <button key={type} type="button" onClick={() => add(type)} className="rounded-sm border border-hairline p-3 text-left hover:bg-elevated">
              <span className="block text-sm font-medium">{BLOCKS[type].label}</span>
              <span className="block text-xs text-secondary">{BLOCKS[type].description}</span>
            </button>
          ))}
        </div>
      </Modal>

      {editing && <SectionEditor key={editing.id} section={editing} onClose={() => setEditing(null)} />}
      {removing && (
        <ConfirmDelete
          what={`blok ${removing.label}`}
          keyword="hapus"
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            remove.mutate(removing.id);
            setRemoving(null);
          }}
        />
      )}

      <Modal open={preview} onClose={() => setPreview(false)} side="full" title={`Preview: ${page.title}`}>
        {/* Tautan dan form dinonaktifkan agar preview tidak bernavigasi atau mengirim pesan. */}
        <div
          className="-m-5 bg-canvas"
          onClickCapture={(e) => (e.target as HTMLElement).closest("a") && e.preventDefault()}
          onSubmitCapture={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {page.slug === "home" ? <HeroSection /> : <h1 className="text-page mx-auto max-w-7xl break-words px-5 py-12 font-display font-bold uppercase sm:px-8">{page.title}</h1>}
          <DynamicSectionRenderer sections={ordered.filter((s) => s.is_visible)} />
        </div>
      </Modal>
    </>
  );
}
