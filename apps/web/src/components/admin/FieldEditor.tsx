import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Image as ImageIcon, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { Content } from "../../lib/api";
import type { Field } from "../../lib/blocks";
import { Button } from "../ui/button";
import { Input, Labeled, Select, Textarea, Toggle } from "../ui/form";
import { MediaPickerDialog } from "./MediaPickerDialog";
import { adminProjectsQuery } from "./hooks";

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const obj = (v: unknown): Content => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Content) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const parseTags = (s: string) => s.split(",").map((t) => t.trim()).filter(Boolean);

function TagsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState(value.join(", "));
  // Pertahankan ketikan mentah selama maknanya sama dengan nilai tersimpan.
  const shown = JSON.stringify(parseTags(draft)) === JSON.stringify(value) ? draft : value.join(", ");
  return (
    <Input
      value={shown}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(parseTags(e.target.value));
      }}
    />
  );
}

function ProjectPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { data = [] } = useQuery(adminProjectsQuery);
  return (
    <div className="max-h-48 space-y-1 overflow-y-auto rounded-sm border border-hairline p-2">
      {data.map((p) => (
        <label key={p.id} className="flex min-h-6 items-center gap-2 text-sm">
          <input type="checkbox" checked={value.includes(p.id)} onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((id) => id !== p.id))} />
          {p.title}
        </label>
      ))}
    </div>
  );
}

export function move<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

export function ItemControls({ index, count, onMove, onRemove }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void }) {
  return (
    <div className="flex justify-end">
      <Button variant="ghost" size="icon" aria-label="Naikkan" disabled={index === 0} onClick={() => onMove(index - 1)}><ArrowUp className="size-4" /></Button>
      <Button variant="ghost" size="icon" aria-label="Turunkan" disabled={index === count - 1} onClick={() => onMove(index + 1)}><ArrowDown className="size-4" /></Button>
      <Button variant="ghost" size="icon" aria-label="Hapus item" onClick={onRemove}><Trash2 className="size-4" /></Button>
    </div>
  );
}

function MediaField({
  label,
  url,
  onPick,
  onUrlChange,
  onClear,
}: {
  label: string;
  url: string;
  onPick: (asset: { id: string; public_url: string; alt_text: string }) => void;
  onUrlChange: (url: string) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <Labeled label={label}>
        <div className="flex gap-2">
          <Input value={url} placeholder="https://…" onChange={(e) => onUrlChange(e.target.value)} />
          <Button variant="outline" onClick={() => setOpen(true)}>
            <ImageIcon className="size-4" /> Pilih
          </Button>
          {url && (
            <Button variant="ghost" size="icon" aria-label={`Hapus ${label}`} onClick={onClear}>
              <X className="size-4" />
            </Button>
          )}
        </div>
      </Labeled>
      {url && (
        <img
          src={url}
          alt=""
          className="max-h-32 rounded-sm border border-hairline bg-canvas object-contain"
        />
      )}
      <MediaPickerDialog open={open} onClose={() => setOpen(false)} onSelect={onPick} title={`Pilih ${label}`} />
    </div>
  );
}

export function FieldEditor({ fields, value, onChange }: { fields: Field[]; value: Content; onChange: (v: Content) => void }) {
  const set = (name: string, next: unknown) => {
    const copy = { ...value };
    if (next === undefined) delete copy[name];
    else copy[name] = next;
    onChange(copy);
  };

  return (
    <div className="space-y-4">
      {fields.map((f) => {
        const v = value[f.name];
        switch (f.kind) {
          case "text":
            return <Labeled key={f.name} label={f.label}><Input value={str(v)} onChange={(e) => set(f.name, e.target.value)} /></Labeled>;
          case "media":
            return (
              <MediaField
                key={f.name}
                label={f.label}
                url={str(v)}
                onPick={(asset) => {
                  const next: Content = { ...value, [f.name]: asset.public_url };
                  if (f.idField) next[f.idField] = asset.id;
                  if (f.altField && !str(value[f.altField]).trim()) next[f.altField] = asset.alt_text;
                  onChange(next);
                }}
                onUrlChange={(url) => {
                  const next: Content = { ...value, [f.name]: url };
                  if (f.idField) next[f.idField] = null;
                  onChange(next);
                }}
                onClear={() => {
                  const next: Content = { ...value, [f.name]: "" };
                  if (f.idField) next[f.idField] = null;
                  onChange(next);
                }}
              />
            );
          case "textarea":
            return <Labeled key={f.name} label={f.label}><Textarea value={str(v)} onChange={(e) => set(f.name, e.target.value)} /></Labeled>;
          case "number":
            return (
              <Labeled key={f.name} label={f.label}>
                <Input type="number" value={str(v)} onChange={(e) => set(f.name, e.target.value === "" ? undefined : Number(e.target.value))} />
              </Labeled>
            );
          case "switch":
            return <Toggle key={f.name} label={f.label} checked={v === true} onChange={(c) => set(f.name, c)} />;
          case "select":
            return (
              <Labeled key={f.name} label={f.label}>
                <Select value={str(v)} onChange={(e) => set(f.name, e.target.value)}>
                  {f.options.map((o) => <option key={o} value={o}>{o || "— tidak ada —"}</option>)}
                </Select>
              </Labeled>
            );
          case "tags":
            return <Labeled key={f.name} label={f.label}><TagsInput value={arr(v).map(str)} onChange={(t) => set(f.name, t)} /></Labeled>;
          case "projects":
            return (
              <fieldset key={f.name}>
                <legend className="mb-1 text-sm text-secondary">{f.label}</legend>
                <ProjectPicker value={arr(v).map(str)} onChange={(t) => set(f.name, t)} />
              </fieldset>
            );
          case "group":
            return (
              <fieldset key={f.name} className="rounded-sm border border-hairline p-3">
                <legend className="px-1 text-sm text-secondary">{f.label}</legend>
                <FieldEditor fields={f.fields} value={obj(v)} onChange={(next) => set(f.name, Object.values(next).some((x) => x !== "") ? next : undefined)} />
              </fieldset>
            );
          case "list": {
            const items = arr(v).map(obj);
            return (
              <fieldset key={f.name} className="space-y-3">
                <legend className="text-sm text-secondary">{f.label}</legend>
                {items.map((item, i) => (
                  <div key={i} className="rounded-sm border border-hairline p-3">
                    <ItemControls index={i} count={items.length} onMove={(to) => set(f.name, move(items, i, to))} onRemove={() => set(f.name, items.filter((_, j) => j !== i))} />
                    <FieldEditor fields={f.fields} value={item} onChange={(next) => set(f.name, items.map((old, j) => (j === i ? next : old)))} />
                  </div>
                ))}
                <Button variant="outline" onClick={() => set(f.name, [...items, structuredClone(f.empty)])}><Plus className="size-4" /> Tambah</Button>
              </fieldset>
            );
          }
        }
      })}
    </div>
  );
}
