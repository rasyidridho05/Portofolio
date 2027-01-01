import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { PageHeader, QueryState } from "../../components/admin/common";
import { statsQuery } from "../../components/admin/hooks";
import { Button } from "../../components/ui/button";

export const Route = createFileRoute("/admin/")({ component: Overview });

function Overview() {
  const { data, error } = useQuery(statsQuery);
  const cards = data && [
    ["Halaman published", data.pages_published],
    ["Halaman draft", data.pages_draft],
    ["Total proyek", data.projects_total],
    ["Pesan belum dibaca", data.messages_unread],
    ["Media", `${data.media_count} · ${(data.media_bytes / 1024 / 1024).toFixed(1)} MB`],
  ];
  return (
    <>
      <PageHeader title="Overview">
        <Button asChild><Link to="/admin/pages" search={{ new: true }}><Plus className="size-4" /> New Page</Link></Button>
        <Button asChild variant="outline"><Link to="/admin/projects" search={{ new: true }}><Plus className="size-4" /> New Project</Link></Button>
      </PageHeader>
      {cards ? (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {cards.map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse rounded-md border border-hairline bg-surface p-4">
              <dt className="text-sm text-secondary">{label}</dt>
              <dd className="font-display text-3xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      ) : <QueryState error={error} />}
    </>
  );
}
