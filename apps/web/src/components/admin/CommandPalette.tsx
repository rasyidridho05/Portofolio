import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Command } from "cmdk";
import { Modal } from "../ui/modal";
import { adminProjectsQuery, pagesQuery } from "./hooks";

const item = "flex min-h-10 cursor-pointer items-center rounded-sm px-3 text-sm data-[selected=true]:bg-elevated";
const group = "[&_[cmdk-group-heading]]:eyebrow [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2";

export function CommandPalette({ open, onClose, onLogout }: { open: boolean; onClose: () => void; onLogout: () => void }) {
  const navigate = useNavigate();
  const pages = useQuery({ ...pagesQuery, enabled: open }).data ?? [];
  const projects = useQuery({ ...adminProjectsQuery, enabled: open }).data ?? [];
  const run = (action: () => unknown) => () => {
    onClose();
    void action();
  };
  return (
    <Modal open={open} onClose={onClose} title="Command Palette">
      <Command label="Command Palette">
        <Command.Input autoFocus placeholder="Cari halaman, proyek, aksi…" className="mb-2 min-h-10 w-full rounded-sm border border-hairline bg-elevated px-3 text-sm" />
        <Command.List className="max-h-80 overflow-y-auto">
          <Command.Empty className="p-3 text-sm text-secondary">Tidak ditemukan.</Command.Empty>
          <Command.Group heading="Navigasi" className={group}>
            {([["Overview", "/admin"], ["Pages", "/admin/pages"], ["Projects", "/admin/projects"], ["Media", "/admin/media"], ["Messages", "/admin/messages"], ["Settings", "/admin/settings"], ["Lihat situs", "/"]] as const).map(([label, to]) => (
              <Command.Item key={to} className={item} onSelect={run(() => navigate({ to }))}>{label}</Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading="Aksi" className={group}>
            <Command.Item className={item} onSelect={run(() => navigate({ to: "/admin/pages", search: { new: true } }))}>New Page</Command.Item>
            <Command.Item className={item} onSelect={run(() => navigate({ to: "/admin/projects", search: { new: true } }))}>New Project</Command.Item>
            <Command.Item className={item} onSelect={run(onLogout)}>Logout</Command.Item>
          </Command.Group>
          <Command.Group heading="Builder halaman" className={group}>
            {pages.map((p) => (
              <Command.Item key={p.id} value={`page ${p.title} ${p.slug}`} className={item} onSelect={run(() => navigate({ to: "/admin/pages/$pageId/builder", params: { pageId: p.id } }))}>{p.title}</Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading="Edit proyek" className={group}>
            {projects.map((p) => (
              <Command.Item key={p.id} value={`project ${p.title}`} className={item} onSelect={run(() => navigate({ to: "/admin/projects", search: { edit: p.id } }))}>{p.title}</Command.Item>
            ))}
          </Command.Group>
        </Command.List>
      </Command>
    </Modal>
  );
}
