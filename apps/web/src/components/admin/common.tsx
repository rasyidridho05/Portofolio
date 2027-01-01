import { useState, type ReactNode } from "react";
import type { ContentStatus } from "../../lib/api";
import { SeoHead } from "../../lib/seo";
import { Button } from "../ui/button";
import { Input, Labeled } from "../ui/form";
import { Modal } from "../ui/modal";

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <SeoHead title={`${title} · Admin`} noindex />
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

// Warna status hanya dipakai di area admin.
const STATUS: Record<ContentStatus, string> = {
  published: "border-[#22c55e] bg-[#052e16] text-[#22c55e]",
  draft: "border-[#f59e0b] bg-[#451a03] text-[#f59e0b]",
  archived: "border-hairline text-secondary",
};

export const StatusBadge = ({ status }: { status: ContentStatus }) => (
  <span className={`self-center rounded-sm border px-2 py-0.5 font-mono text-xs ${STATUS[status]}`}>{status}</span>
);

export function QueryState({ error }: { error: Error | null }) {
  return <p role="status" className="text-secondary">{error ? `Gagal memuat: ${error.message}` : "Memuat…"}</p>;
}

/** Konfirmasi ganda: lanjutkan, lalu ketik ulang kata kunci. */
export function ConfirmDelete({ keyword, what, onConfirm, onClose }: { keyword: string; what: string; onConfirm: () => void; onClose: () => void }) {
  const [step, setStep] = useState(1);
  const [typed, setTyped] = useState("");
  return (
    <Modal open onClose={onClose} title={`Hapus ${what}?`}>
      {step === 1 ? (
        <div className="space-y-4">
          <p className="text-sm text-secondary">Tindakan ini permanen dan tidak dapat dibatalkan.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Batal</Button>
            <Button variant="danger" onClick={() => setStep(2)}>Lanjut hapus</Button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed === keyword) onConfirm();
          }}
        >
          <Labeled label={`Ketik "${keyword}" untuk mengonfirmasi`}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
          </Labeled>
          <div className="flex justify-end">
            <Button type="submit" variant="danger" disabled={typed !== keyword}>Hapus permanen</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
