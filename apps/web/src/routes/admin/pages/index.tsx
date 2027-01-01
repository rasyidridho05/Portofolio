import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Blocks, Copy, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { ConfirmDelete, PageHeader, QueryState, StatusBadge } from "../../../components/admin/common";
import { DataTable, type Columns } from "../../../components/admin/DataTable";
import { pagesQuery, STATUSES, useAdminMutation } from "../../../components/admin/hooks";
import { PageForm } from "../../../components/admin/PageForm";
import { Button } from "../../../components/ui/button";
import { request, type Page } from "../../../lib/api";

export const Route = createFileRoute("/admin/pages/")({
  validateSearch: (s: Record<string, unknown>): { new?: boolean } => (s.new ? { new: true } : {}),
  component: Pages,
});

function Pages() {
  const { data, error } = useQuery(pagesQuery);
  const creating = Route.useSearch().new === true;
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Page | null>(null);
  const [removing, setRemoving] = useState<Page | null>(null);
  const duplicate = useAdminMutation((id: string) => request(`/admin/pages/${id}/duplicate`, { method: "POST" }), "Halaman diduplikasi");
  const remove = useAdminMutation((id: string) => request(`/admin/pages/${id}`, { method: "DELETE" }), "Halaman dihapus");
  const { mutate: copy } = duplicate;

  const columns = useMemo<Columns<Page>>(
    () => [
      {
        accessorKey: "title",
        header: "Judul",
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-2">
            {row.original.title}
            {row.original.slug === "home" && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-metallic px-1.5 font-mono text-[0.7rem]"><Lock aria-hidden className="size-3" /> LOCKED HERO</span>
            )}
          </span>
        ),
      },
      { accessorKey: "slug", header: "Slug", cell: ({ row }) => <code className="font-mono text-xs">/{row.original.slug}</code> },
      {
        accessorKey: "status",
        header: "Status",
        filterFn: (row, columnId, value: string) => row.getValue(columnId) === value,
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      { accessorKey: "nav_order", header: "Nav", cell: ({ row }) => (row.original.show_in_nav ? `#${row.original.nav_order}` : "—") },
      {
        id: "actions",
        header: "Aksi",
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <span className="flex">
              <Button asChild variant="ghost" size="icon">
                <Link to="/admin/pages/$pageId/builder" params={{ pageId: p.id }} aria-label={`Builder ${p.title}`} title="Builder"><Blocks className="size-4" /></Link>
              </Button>
              <Button variant="ghost" size="icon" aria-label={`Edit ${p.title}`} title="Metadata & SEO" onClick={() => setEditing(p)}><Pencil className="size-4" /></Button>
              <Button variant="ghost" size="icon" aria-label={`Duplikat ${p.title}`} title="Duplikat" onClick={() => copy(p.id)}><Copy className="size-4" /></Button>
              <Button variant="ghost" size="icon" aria-label={`Hapus ${p.title}`} title={p.is_system_page ? "Halaman sistem tidak dapat dihapus" : "Hapus"} disabled={p.is_system_page} onClick={() => setRemoving(p)}><Trash2 className="size-4" /></Button>
            </span>
          );
        },
      },
    ],
    [copy],
  );

  const close = () => {
    setEditing(null);
    if (creating) void navigate({ to: "/admin/pages", search: {} });
  };

  return (
    <>
      <PageHeader title="Pages">
        <Button onClick={() => void navigate({ to: "/admin/pages", search: { new: true } })}><Plus className="size-4" /> New Page</Button>
      </PageHeader>
      {data ? <DataTable data={data} columns={columns} searchLabel="Cari judul atau slug" statuses={STATUSES} /> : <QueryState error={error} />}
      {(creating || editing) && <PageForm key={editing?.id ?? "new"} page={editing ?? undefined} onClose={close} />}
      {removing && (
        <ConfirmDelete
          what={`halaman ${removing.title}`}
          keyword={removing.slug}
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            remove.mutate(removing.id);
            setRemoving(null);
          }}
        />
      )}
    </>
  );
}
