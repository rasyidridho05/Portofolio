import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { z } from "zod";
import { request, type ContentStatus, type Page, type SeoMeta } from "../../lib/api";
import { slugify } from "../../lib/utils";
import { Button } from "../ui/button";
import { FormError, Input, Labeled, Select, Toggle } from "../ui/form";
import { Modal } from "../ui/modal";
import { Tabs } from "../ui/tabs";
import { SeoFields } from "./SeoFields";
import { STATUSES, useAdminMutation } from "./hooks";

const RESERVED = ["admin", "api", "login", "projects", "assets", "sitemap.xml", "robots.txt"];

const schema = (page?: Page) =>
  z.object({
    title: z.string().trim().min(1, "Judul wajib diisi").max(120),
    slug: z.string().refine(
      (s) => s === page?.slug || (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length <= 64 && !RESERVED.includes(s)),
      "Slug: huruf kecil, angka, tanda hubung; bukan slug sistem",
    ),
    nav_order: z.number().int("nav_order harus bilangan bulat"),
  });

export function PageForm({ page, onClose }: { page?: Page; onClose: () => void }) {
  const [slugTouched, setSlugTouched] = useState(!!page);
  const [error, setError] = useState<string | null>(null);
  const save = useAdminMutation(
    (body: object) => request<Page>(page ? `/admin/pages/${page.id}` : "/admin/pages", { method: page ? "PATCH" : "POST", body }),
    page ? "Halaman diperbarui" : "Halaman dibuat",
  );
  const form = useForm({
    defaultValues: {
      title: page?.title ?? "",
      slug: page?.slug ?? "",
      status: (page?.status ?? "draft") as ContentStatus,
      show_in_nav: page?.show_in_nav ?? false,
      show_in_footer: page?.show_in_footer ?? false,
      nav_order: page?.nav_order ?? 100,
      seo_meta: (page?.seo_meta ?? {}) as SeoMeta,
    },
    onSubmit: async ({ value }) => {
      const checked = schema(page).safeParse(value);
      if (!checked.success) return setError(checked.error.issues.map((i) => i.message).join("\n"));
      setError(null);
      await save.mutateAsync(value).then(onClose, (e: Error) => setError(e.message));
    },
  });
  const system = page?.is_system_page === true;

  return (
    <Modal open onClose={onClose} side="right" title={page ? `Metadata: ${page.title}` : "Halaman Baru"}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Subscribe selector={(s) => s.values}>
          {(values) => (
            <Tabs
              tabs={[
                {
                  id: "meta",
                  label: "Metadata",
                  content: (
                    <>
                      <Labeled label="Title">
                        <Input
                          value={values.title}
                          onChange={(e) => {
                            form.setFieldValue("title", e.target.value);
                            if (!slugTouched) form.setFieldValue("slug", slugify(e.target.value));
                          }}
                        />
                      </Labeled>
                      <Labeled label="Slug">
                        <Input
                          value={values.slug}
                          disabled={system}
                          onChange={(e) => {
                            setSlugTouched(true);
                            form.setFieldValue("slug", e.target.value);
                          }}
                        />
                      </Labeled>
                      <Labeled label="Status">
                        <Select value={values.status} disabled={system} onChange={(e) => form.setFieldValue("status", e.target.value as ContentStatus)}>
                          {STATUSES.map((s) => <option key={s}>{s}</option>)}
                        </Select>
                      </Labeled>
                      <Toggle label="Tampil di navbar" checked={values.show_in_nav} onChange={(v) => form.setFieldValue("show_in_nav", v)} />
                      <Toggle label="Tampil di footer" checked={values.show_in_footer} onChange={(v) => form.setFieldValue("show_in_footer", v)} />
                      <Labeled label="Urutan navigasi"><Input type="number" value={values.nav_order} onChange={(e) => form.setFieldValue("nav_order", Number(e.target.value))} /></Labeled>
                    </>
                  ),
                },
                {
                  id: "seo",
                  label: "SEO & Open Graph",
                  content: <SeoFields value={values.seo_meta} onChange={(v) => form.setFieldValue("seo_meta", v)} fallbackTitle={values.title} path={values.slug === "home" ? "/" : `/${values.slug}`} />,
                },
              ]}
            />
          )}
        </form.Subscribe>
        <FormError message={error} />
        <div className="flex justify-end"><Button type="submit" disabled={save.isPending}>Simpan</Button></div>
      </form>
    </Modal>
  );
}
