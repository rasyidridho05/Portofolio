import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Copy, Mail, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDelete, PageHeader, QueryState } from "../../components/admin/common";
import { messagesQuery, useAdminMutation, type Message } from "../../components/admin/hooks";
import { Button } from "../../components/ui/button";
import { request } from "../../lib/api";

export const Route = createFileRoute("/admin/messages")({ component: Messages });

const FILTERS = ["all", "unread", "read", "archived"] as const;
const date = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

function Messages() {
  const { data, error } = useQuery(messagesQuery);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const mark = useAdminMutation(({ id, status }: { id: string; status: Message["status"] }) => request(`/admin/messages/${id}`, { method: "PATCH", body: { status } }), "Status diperbarui");
  const remove = useAdminMutation((id: string) => request(`/admin/messages/${id}`, { method: "DELETE" }), "Pesan dihapus");
  const shown = data?.filter((m) => filter === "all" || m.status === filter) ?? [];
  const open = data?.find((m) => m.id === openId);

  return (
    <>
      <PageHeader title="Messages" />
      <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="Filter status">
        {FILTERS.map((f) => (
          <Button key={f} variant={filter === f ? "default" : "outline"} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</Button>
        ))}
      </div>
      {!data ? <QueryState error={error} /> : (
        <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
          <ul className="space-y-2">
            {shown.map((m) => (
              <li key={m.id}>
                <button type="button" aria-current={m.id === openId} onClick={() => setOpenId(m.id)} className="w-full rounded-md border border-hairline bg-surface p-3 text-left aria-[current=true]:border-metal-highlight">
                  <span className={`block truncate text-sm ${m.status === "unread" ? "font-semibold" : ""}`}>{m.sender_name}</span>
                  <span className="block truncate text-xs text-secondary">{m.subject ?? m.message}</span>
                  <span className="eyebrow">{m.status} · {date(m.created_at)}</span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="text-secondary">Tidak ada pesan.</li>}
          </ul>
          {open && (
            <article className="min-w-0 rounded-md border border-hairline bg-surface p-5">
              <h2 className="font-display text-xl font-semibold">{open.subject ?? "(tanpa subjek)"}</h2>
              <p className="text-sm text-secondary">{open.sender_name} · {open.sender_email} · {date(open.created_at)}</p>
              <p className="my-5 whitespace-pre-wrap break-words">{open.message}</p>
              <div className="flex flex-wrap gap-2">
                {(["read", "unread", "archived"] as const).filter((s) => s !== open.status).map((status) => (
                  <Button key={status} variant="outline" onClick={() => mark.mutate({ id: open.id, status })}>Tandai {status}</Button>
                ))}
                <Button variant="outline" onClick={() => void navigator.clipboard.writeText(open.sender_email).then(() => toast.success("Email disalin"), () => toast.error("Gagal menyalin"))}>
                  <Copy className="size-4" /> Copy email
                </Button>
                <Button asChild variant="outline">
                  <a href={`mailto:${encodeURIComponent(open.sender_email)}?subject=${encodeURIComponent(`Re: ${open.subject ?? "Pesan dari portfolio"}`)}`}><Mail className="size-4" /> Balas</a>
                </Button>
                <Button variant="danger" onClick={() => setRemoving(true)}><Trash2 className="size-4" /> Hapus</Button>
              </div>
            </article>
          )}
        </div>
      )}
      {removing && open && (
        <ConfirmDelete
          what="pesan"
          keyword="hapus"
          onClose={() => setRemoving(false)}
          onConfirm={() => {
            remove.mutate(open.id);
            setRemoving(false);
            setOpenId(null);
          }}
        />
      )}
    </>
  );
}
