import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { ConfirmDelete, PageHeader, QueryState, StatusBadge } from "../../components/admin/common";
import { DataTable, type Columns } from "../../components/admin/DataTable";
import { adminProjectsQuery, STATUSES, useAdminMutation } from "../../components/admin/hooks";
import { ProjectForm } from "../../components/admin/ProjectForm";
import { Button } from "../../components/ui/button";
import { request, type Project } from "../../lib/api";

export const Route = createFileRoute("/admin/projects")({
  validateSearch: (s: Record<string, unknown>): { new?: boolean; edit?: string } => ({
    ...(s.new ? { new: true } : {}),
    ...(typeof s.edit === "string" ? { edit: s.edit } : {}),
  }),
  component: Projects,
});

function Projects() {
  const { data, error } = useQuery(adminProjectsQuery);
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState<Project | null>(null);
  const remove = useAdminMutation((id: string) => request(`/admin/projects/${id}`, { method: "DELETE" }), "Proyek dihapus");
  const editing = data?.find((p) => p.id === search.edit);

  const columns = useMemo<Columns<Project>>(
    () => [
      { accessorKey: "title", header: "Judul" },
      { accessorKey: "category", header: "Kategori", cell: ({ row }) => row.original.category || "—" },
      { accessorKey: "year", header: "Tahun", cell: ({ row }) => row.original.year || "—" },
      { accessorKey: "featured_order", header: "Featured", cell: ({ row }) => (row.original.is_featured ? `#${row.original.featured_order}` : "—") },
      {
        accessorKey: "status",
        header: "Status",
        filterFn: (row, columnId, value: string) => row.getValue(columnId) === value,
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "actions",
        header: "Aksi",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="flex">
            <Button variant="ghost" size="icon" aria-label={`Edit ${row.original.title}`} onClick={() => void navigate({ to: "/admin/projects", search: { edit: row.original.id } })}><Pencil className="size-4" /></Button>
            <Button variant="ghost" size="icon" aria-label={`Hapus ${row.original.title}`} onClick={() => setRemoving(row.original)}><Trash2 className="size-4" /></Button>
          </span>
        ),
      },
    ],
    [navigate],
  );
  const close = () => void navigate({ to: "/admin/projects", search: {} });

  return (
    <>
      <PageHeader title="Projects">
        <Button onClick={() => void navigate({ to: "/admin/projects", search: { new: true } })}><Plus className="size-4" /> New Project</Button>
      </PageHeader>
      {data ? <DataTable data={data} columns={columns} searchLabel="Cari proyek" statuses={STATUSES} /> : <QueryState error={error} />}
      {(search.new || editing) && <ProjectForm key={editing?.id ?? "new"} project={editing} onClose={close} />}
      {removing && (
        <ConfirmDelete
          what={`proyek ${removing.title}`}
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
