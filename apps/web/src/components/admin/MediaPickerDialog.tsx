/** Reusable Media Uploader (direct-to-R2 presigned PUT) dan <MediaPickerDialog />. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Image as ImageIcon, ShieldAlert, UploadCloud, X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import {
  request,
  uploadToPresignedUrl,
  type MediaAsset,
  type PresignResponse,
} from "../../lib/api";
import { Button } from "../ui/button";
import { FormError, Input, Labeled } from "../ui/form";
import { Modal } from "../ui/modal";
import { Tabs } from "../ui/tabs";
import { mediaQuery } from "./hooks";

const ALLOWED_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);
const MAX_RASTER = 10 * 1024 * 1024;
const MAX_SVG = 1 * 1024 * 1024;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readDimensions(file: File): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = img.naturalWidth > 0 && img.naturalHeight > 0
        ? { width: img.naturalWidth, height: img.naturalHeight }
        : {};
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

interface PendingUpload {
  objectKey: string;
  publicUrl: string;
  previewUrl: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  fileName: string;
}

export function MediaUploader({ onUploaded }: { onUploaded: (asset: MediaAsset) => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [pending, setPending] = useState<PendingUpload | null>(null);
  const [altText, setAltText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanupPreview = (item: PendingUpload | null) => {
    if (item?.previewUrl.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl);
  };

  const handleFile = async (file: File) => {
    setError(null);
    if (!ALLOWED_MIMES.has(file.type)) {
      setError("Format tidak didukung. Gunakan PNG, JPEG, WebP, atau SVG.");
      return;
    }
    const max = file.type === "image/svg+xml" ? MAX_SVG : MAX_RASTER;
    if (file.size <= 0 || file.size > max) {
      setError(`Ukuran file harus 1 byte – ${formatBytes(max)}.`);
      return;
    }

    // Jika sebelumnya ada upload yang belum dikonfirmasi, buang dulu dari R2.
    if (pending) {
      void request("/admin/media/discard", { method: "POST", body: { object_key: pending.objectKey } }).catch(() => null);
      cleanupPreview(pending);
      setPending(null);
    }

    setProgress(1);
    try {
      const dims = await readDimensions(file);
      const presign = await request<PresignResponse>("/admin/media/presign", {
        method: "POST",
        body: { mime_type: file.type, size_bytes: file.size },
      });
      await uploadToPresignedUrl(presign, file, (pct) => setProgress(pct));
      const previewUrl = URL.createObjectURL(file);
      const defaultAlt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
      setAltText(defaultAlt);
      setPending({
        objectKey: presign.object_key,
        publicUrl: presign.public_url,
        previewUrl,
        mimeType: file.type,
        sizeBytes: file.size,
        width: dims.width,
        height: dims.height,
        fileName: file.name,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload gagal");
    } finally {
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  };

  const confirm = async () => {
    if (!pending) return;
    const trimmed = altText.trim();
    if (!trimmed) {
      setError("Alt text wajib diisi sebelum menyimpan aset.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const asset = await request<MediaAsset>("/admin/media/confirm", {
        method: "POST",
        body: {
          object_key: pending.objectKey,
          alt_text: trimmed,
          ...(pending.width ? { width: pending.width } : {}),
          ...(pending.height ? { height: pending.height } : {}),
        },
      });
      cleanupPreview(pending);
      setPending(null);
      setAltText("");
      await qc.invalidateQueries({ queryKey: ["admin"] });
      toast.success("Aset media tersimpan");
      onUploaded(asset);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan metadata media");
    } finally {
      setSaving(false);
    }
  };

  const discard = async () => {
    if (!pending) return;
    const key = pending.objectKey;
    cleanupPreview(pending);
    setPending(null);
    setAltText("");
    setError(null);
    await request("/admin/media/discard", { method: "POST", body: { object_key: key } }).catch(() => null);
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center rounded-md border border-dashed p-6 text-center transition-colors ${
          dragging ? "border-metal-highlight bg-elevated" : "border-metallic bg-surface/60"
        }`}
      >
        <UploadCloud aria-hidden className="size-8 text-metal-highlight" />
        <p className="mt-2 text-sm font-medium">Seret gambar ke sini atau pilih file</p>
        <p className="mt-1 text-xs text-secondary">PNG, JPEG, WebP (maks 10 MB) · SVG (maks 1 MB) · Upload langsung ke Cloudflare R2</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />
        <Button
          variant="outline"
          className="mt-4"
          disabled={progress !== null || saving}
          onClick={() => inputRef.current?.click()}
        >
          Pilih File
        </Button>

        {progress !== null && (
          <div className="mt-4 w-full max-w-sm space-y-1">
            <div className="h-2 overflow-hidden rounded-full bg-elevated">
              <div
                className="h-full bg-metal-highlight transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="font-mono text-xs text-secondary">Mengunggah langsung ke R2… {progress}%</p>
          </div>
        )}
      </div>

      {pending && (
        <div className="rounded-md border border-metallic bg-elevated/60 p-4 space-y-4">
          <div className="flex flex-wrap items-start gap-4">
            <img
              src={pending.previewUrl}
              alt={altText || pending.fileName}
              className="size-24 shrink-0 rounded-sm border border-hairline bg-canvas object-contain"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-sm font-medium">{pending.fileName}</p>
              <p className="font-mono text-xs text-secondary">
                {pending.mimeType} · {formatBytes(pending.sizeBytes)}
                {pending.width && pending.height ? ` · ${pending.width}×${pending.height}` : ""}
              </p>
              <p className="truncate font-mono text-xs text-secondary">{pending.objectKey}</p>
            </div>
          </div>

          {pending.mimeType === "image/svg+xml" && (
            <div className="flex items-start gap-2 rounded-sm border border-[#f59e0b]/40 bg-[#451a03]/60 p-3 text-xs text-[#fcd34d]">
              <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <p>
                <strong>Catatan Keamanan SVG:</strong> Upload SVG dibatasi khusus admin, dipindai dari skrip/event handler saat konfirmasi, dan dikirim dengan header{" "}
                <code>Content-Disposition: attachment</code> agar tidak mengeksekusi skrip jika dibuka langsung.
              </p>
            </div>
          )}

          <Labeled label="Alt text (wajib untuk aksesibilitas & SEO)" hint={<span className="text-xs text-secondary">{altText.trim().length}/300</span>}>
            <Input
              value={altText}
              maxLength={300}
              placeholder="Deskripsikan gambar secara ringkas dan jelas…"
              onChange={(e) => setAltText(e.target.value)}
            />
          </Labeled>

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={saving} onClick={() => void discard()}>
              <X className="size-4" /> Batalkan &amp; hapus dari R2
            </Button>
            <Button disabled={saving || !altText.trim()} onClick={() => void confirm()}>
              <Check className="size-4" /> {saving ? "Menyimpan…" : "Konfirmasi & Simpan"}
            </Button>
          </div>
        </div>
      )}

      <FormError message={error} />
    </div>
  );
}

interface MediaPickerDialogProps {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: MediaAsset) => void;
  title?: string;
}

export function MediaPickerDialog({ open, onClose, onSelect, title = "Pilih Aset Media" }: MediaPickerDialogProps) {
  const { data = [], isPending, error } = useQuery({ ...mediaQuery, enabled: open });
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const filtered = q
    ? data.filter((m) => m.alt_text.toLowerCase().includes(q) || m.object_key.toLowerCase().includes(q))
    : data;

  const choose = (asset: MediaAsset) => {
    onSelect(asset);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} side="right" title={title}>
      <Tabs
        tabs={[
          {
            id: "library",
            label: `Library (${data.length})`,
            content: (
              <div className="space-y-4">
                <Input
                  value={search}
                  placeholder="Cari berdasarkan alt text atau nama objek…"
                  onChange={(e) => setSearch(e.target.value)}
                />
                {isPending && <p className="text-sm text-secondary">Memuat media…</p>}
                {error && <FormError message={error.message} />}
                {!isPending && filtered.length === 0 && (
                  <div className="flex flex-col items-center gap-2 rounded-md border border-hairline p-8 text-center text-sm text-secondary">
                    <ImageIcon aria-hidden className="size-8 text-muted" />
                    <p>Belum ada aset media yang cocok. Pindah ke tab “Upload Baru”.</p>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {filtered.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => choose(asset)}
                      className="group flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas text-left transition-colors hover:border-metal-highlight"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-elevated">
                        <img
                          src={asset.public_url}
                          alt={asset.alt_text}
                          loading="lazy"
                          className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      </div>
                      <div className="p-2">
                        <p className="truncate text-xs font-medium text-primary">{asset.alt_text}</p>
                        <p className="font-mono text-[11px] text-secondary">{formatBytes(asset.size_bytes)}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ),
          },
          {
            id: "upload",
            label: "Upload Baru",
            content: <MediaUploader onUploaded={choose} />,
          },
        ]}
      />
    </Modal>
  );
}
