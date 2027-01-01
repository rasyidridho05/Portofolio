import { Image as ImageIcon } from "lucide-react";
import { useState } from "react";
import type { SeoMeta } from "../../lib/api";
import { Button } from "../ui/button";
import { Input, Labeled, Textarea, Toggle } from "../ui/form";
import { MediaPickerDialog } from "./MediaPickerDialog";

function Counter({ value, min, max }: { value: string; min: number; max: number }) {
  const n = value.length;
  return <span className={n === 0 || (n >= min && n <= max) ? "" : "text-[#f59e0b]"}>{n} / {min}–{max}</span>;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function SeoFields({ value, onChange, fallbackTitle, path }: { value: SeoMeta; onChange: (v: SeoMeta) => void; fallbackTitle: string; path: string }) {
  const [picker, setPicker] = useState(false);
  const set = (patch: Partial<SeoMeta>) => onChange({ ...value, ...patch });
  const title = value.title ?? "";
  const description = value.description ?? "";
  return (
    <>
      <Labeled label="Meta title" hint={<Counter value={title} min={50} max={60} />}>
        <Input value={title} maxLength={120} onChange={(e) => set({ title: e.target.value })} />
      </Labeled>
      <Labeled label="Meta description" hint={<Counter value={description} min={140} max={160} />}>
        <Textarea value={description} maxLength={320} onChange={(e) => set({ description: e.target.value })} />
      </Labeled>
      <Labeled label="OG image URL">
        <div className="flex gap-2">
          <Input value={value.og_image_url ?? ""} onChange={(e) => set({ og_image_url: e.target.value })} placeholder="https://" />
          <Button variant="outline" onClick={() => setPicker(true)}><ImageIcon className="size-4" /> Pilih</Button>
        </div>
      </Labeled>
      {value.og_image_url && (
        <img src={value.og_image_url} alt="" className="max-h-28 rounded-sm border border-hairline bg-canvas object-contain" />
      )}
      <MediaPickerDialog
        open={picker}
        onClose={() => setPicker(false)}
        onSelect={(asset) => set({ og_image_url: asset.public_url })}
        title="Pilih OG Image"
      />
      <Labeled label="Canonical URL"><Input value={value.canonical_url ?? ""} onChange={(e) => set({ canonical_url: e.target.value })} placeholder="https://" /></Labeled>
      <Toggle label="noindex (sembunyikan dari mesin pencari dan sitemap)" checked={value.noindex === true} onChange={(noindex) => set({ noindex })} />
      <figure>
        <figcaption className="mb-1 text-sm text-secondary">Pratinjau hasil pencarian</figcaption>
        <div className="rounded-sm border border-hairline bg-canvas p-4">
          <p className="truncate text-xs text-secondary">{value.canonical_url || window.location.origin + path}</p>
          <p className="text-lg text-[#8ab4f8]">{clip(title || `${fallbackTitle} — Muhammad Rasyid Ridho`, 60)}</p>
          <p className="text-sm text-secondary">{clip(description || "Deskripsi default akan dipakai.", 160)}</p>
        </div>
        {value.noindex && <p className="mt-1 text-sm text-[#f59e0b]">Halaman ini tidak akan diindeks.</p>}
      </figure>
    </>
  );
}
