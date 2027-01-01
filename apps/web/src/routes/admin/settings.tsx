import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { PageHeader, QueryState } from "../../components/admin/common";
import { FieldEditor } from "../../components/admin/FieldEditor";
import { settingsQuery, useAdminMutation } from "../../components/admin/hooks";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/form";
import { request, type Content, type Settings } from "../../lib/api";
import { formatIssues, type Field } from "../../lib/blocks";

export const Route = createFileRoute("/admin/settings")({ component: SettingsPage });

const FIELDS: Field[] = [
  { kind: "text", name: "brand_name", label: "Brand name" },
  { kind: "text", name: "availability_text", label: "Availability text" },
  { kind: "text", name: "public_email", label: "Email publik" },
  { kind: "list", name: "social_links", label: "Tautan sosial", empty: { label: "", url: "" }, fields: [
    { kind: "text", name: "label", label: "Label" },
    { kind: "text", name: "url", label: "URL" },
  ] },
  { kind: "textarea", name: "footer_note", label: "Footer note" },
  { kind: "media", name: "default_og_image_url", label: "Default OG image URL" },
];

const schema = z.object({
  brand_name: z.string().trim().min(1, "Wajib diisi"),
  availability_text: z.string().trim().min(1, "Wajib diisi"),
  public_email: z.union([z.literal(""), z.email("Email tidak valid")]),
  social_links: z.array(z.object({ label: z.string().trim().min(1, "Wajib diisi"), url: z.string().regex(/^(https?:\/\/|mailto:)/i, "Gunakan https:// atau mailto:") })).max(12),
});

function Form({ settings }: { settings: Settings }) {
  const [error, setError] = useState<string | null>(null);
  const save = useAdminMutation((body: Content) => request("/admin/settings", { method: "PATCH", body }), "Pengaturan disimpan");
  const form = useForm({
    defaultValues: {
      data: { ...settings, public_email: settings.public_email ?? "", footer_note: settings.footer_note ?? "", default_og_image_url: settings.default_og_image_url ?? "" } as Content,
    },
    onSubmit: async ({ value }) => {
      const checked = schema.safeParse(value.data);
      if (!checked.success) return setError(formatIssues(checked.error));
      setError(null);
      await save.mutateAsync(value.data).catch((e: Error) => setError(e.message));
    },
  });
  return (
    <form
      className="max-w-2xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="data">{(field) => <FieldEditor fields={FIELDS} value={field.state.value} onChange={(v) => field.handleChange(v)} />}</form.Field>
      <FormError message={error} />
      <Button type="submit" disabled={save.isPending}>Simpan pengaturan</Button>
    </form>
  );
}

function SettingsPage() {
  const { data, error } = useQuery(settingsQuery);
  return (
    <>
      <PageHeader title="Settings" />
      {data ? <Form settings={data} /> : <QueryState error={error} />}
    </>
  );
}
