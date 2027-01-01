import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Copy, Image as ImageIcon, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader, QueryState } from "../../components/admin/common";
import { formatBytes, MediaUploader } from "../../components/admin/MediaPickerDialog";
import { mediaQuery, useAdminMutation } from "../../components/admin/hooks";
import { Button } from "../../components/ui/button";
import { FormError, Input, Labeled } from "../../components/ui/form";
import { Modal } from "../../components/ui/modal";
import { ApiError, request, type MediaAsset, type MediaUsage } from "../../lib/api";

export const Route = createFileRoute("/admin/media")({ component: MediaLibraryPage });

interface DeleteState {
  asset: MediaAsset;
  usages: MediaUsage[];
  needsForce: boolean;
}

function MediaLibraryPage() {
  const { data, error } = useQuery(mediaQuery);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<MediaAsset | null>(null);
  const [editAlt, setEditAlt] = useState("");
  const [deleting, setDeleting] = useState<DeleteState | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const patchAlt = useAdminMutation(
    ({ id, alt_text }: { id: string; alt_text: string }) =>
      request<MediaAsset>(`/admin/media/${id}`, { method: "PATCH", body: { alt_text } }),
    "Alt text diperbarui",
  );

  const removeMedia = useAdminMutation(
    ({ id, force }: { id: string; force: boolean }) =>
      request(`/admin/media/${id}${force ? "?force=true" : ""}`, { method: "DELETE" }),
    "Aset media dihapus",
  );

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("URL disalin ke clipboard");
    } catch {
      toast.error("Gagal menyalin URL");
    }
  };

  const startDelete = async (asset: MediaAsset) => {
    setDeleteError(null);
    const usages = await request<MediaUsage[]>(`/admin/media/${asset.id}/usage`).catch(() => []);
    setDeleting({ asset, usages, needsForce: usages.length > 0 });
  };

  const executeDelete = async (force: boolean) => {
    if (!deleting) return;
    setDeleteError(null);
    try {
      await removeMedia.mutateAsync({ id: deleting.asset.id, force });
      setDeleting(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === "in_use") {
        const details = e.details as { usages?: MediaUsage[] } | undefined;
        setDeleting({ ...deleting, usages: details?.usages ?? deleting.usages, needsForce: true });
      } else {
        setDeleteError(e instanceof Error ? e.message : "Gagal menghapus media");
      }
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = (data ?? []).filter(
    (m) => !q || m.alt_text.toLowerCase().includes(q) || m.object_key.toLowerCase().includes(q),
  );

  return (
    <>
      <PageHeader title="Media Library" />

      <div className="space-y-8">
        <section aria-label="Upload media baru" className="rounded-md border border-hairline bg-surface p-5">
          <h2 className="mb-3 font-display text-lg font-semibold">Upload ke Cloudflare R2</h2>
          <MediaUploader onUploaded={() => void 0} />
        </section>

        <section aria-label="Daftar aset media" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">Aset Tersimpan ({data?.length ?? 0})</h2>
            <div className="w-full sm:w-72">
              <Input
                value={search}
                placeholder="Cari alt text atau object key…"
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {!data ? (
            <QueryState error={error} />
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-md border border-hairline bg-surface p-10 text-center text-secondary">
              <ImageIcon aria-hidden className="size-8 text-muted" />
              <p>{q ? "Tidak ada media yang cocok dengan pencarian." : "Belum ada aset media yang diunggah."}</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((asset) => (
                <article
                  key={asset.id}
                  className="flex flex-col overflow-hidden rounded-md border border-hairline bg-surface"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-canvas">
                    <img
                      src={asset.public_url}
                      alt={asset.alt_text}
                      loading="lazy"
                      className="size-full object-contain"
                    />
                    <span className="absolute right-2 top-2 rounded-sm border border-metallic bg-canvas/85 px-1.5 py-0.5 font-mono text-[10px] uppercase text-secondary">
                      {asset.mime_type.replace("image/", "")}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-3">
                    <div className="space-y-1">
                      <p className="line-clamp-2 text-sm font-medium text-primary">{asset.alt_text}</p>
                      <p className="font-mono text-xs text-secondary">
                        {formatBytes(asset.size_bytes)}
                        {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-1 border-t border-hairline pt-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Salin URL ${asset.alt_text}`}
                        onClick={() => void copyUrl(asset.public_url)}
                      >
                        <Copy className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit alt text ${asset.alt_text}`}
                        onClick={() => {
                          setEditing(asset);
                          setEditAlt(asset.alt_text);
                        }}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Hapus ${asset.alt_text}`}
                        onClick={() => void startDelete(asset)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {editing && (
        <Modal open onClose={() => setEditing(null)} title="Edit Alt Text">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editAlt.trim()) return;
              void patchAlt.mutateAsync({ id: editing.id, alt_text: editAlt.trim() }).then(() => setEditing(null));
            }}
          >
            <img
              src={editing.public_url}
              alt={editAlt}
              className="max-h-44 w-full rounded-sm border border-hairline bg-canvas object-contain"
            />
            <Labeled label="Alt text (wajib)">
              <Input value={editAlt} maxLength={300} onChange={(e) => setEditAlt(e.target.value)} autoFocus />
            </Labeled>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(null)}>Batal</Button>
              <Button type="submit" disabled={patchAlt.isPending || !editAlt.trim()}>Simpan</Button>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <Modal open onClose={() => setDeleting(null)} title="Hapus Aset Media?">
          <div className="space-y-4">
            <p className="text-sm text-secondary">
              Objek <code>{deleting.asset.object_key}</code> akan dihapus permanen dari Cloudflare R2 dan database.
            </p>
            {deleting.usages.length > 0 && (
              <div className="space-y-2 rounded-sm border border-[#f59e0b]/40 bg-[#451a03]/60 p-3 text-sm text-[#fcd34d]">
                <p className="flex items-center gap-2 font-medium">
                  <AlertTriangle aria-hidden className="size-4 shrink-0" />
                  Aset ini masih dipakai di {deleting.usages.length} tempat:
                </p>
                <ul className="list-disc space-y-1 pl-5 text-xs">
                  {deleting.usages.map((u, i) => (
                    <li key={i}>
                      <strong>{u.title}</strong> ({u.kind} · <code>{u.field}</code>)
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <FormError message={deleteError} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleting(null)}>Batal</Button>
              <Button
                variant="danger"
                disabled={removeMedia.isPending}
                onClick={() => void executeDelete(deleting.needsForce)}
              >
                {deleting.needsForce ? "Tetap Hapus Paksa" : "Hapus Permanen"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
