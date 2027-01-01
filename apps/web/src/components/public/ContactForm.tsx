import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { request } from "../../lib/api";
import { solidCta } from "./SmartLink";

const schema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(100),
  email: z.email("Email tidak valid"),
  subject: z.string().max(150),
  message: z.string().trim().min(10, "Pesan minimal 10 karakter").max(5000),
  budget: z.string().max(100),
  timeline: z.string().max(100),
  website: z.string(),
});

const FIELDS = [
  { name: "name", label: "Nama", type: "text", auto: "name" },
  { name: "email", label: "Email", type: "email", auto: "email" },
  { name: "subject", label: "Subjek (opsional)", type: "text", auto: "off" },
  { name: "budget", label: "Anggaran (opsional)", type: "text", auto: "off" },
  { name: "timeline", label: "Timeline (opsional)", type: "text", auto: "off" },
] as const;

const input = "mt-1 w-full rounded-sm border border-hairline bg-elevated px-3 py-3 text-primary";

export function ContactForm({ showBudget, showTimeline }: { showBudget: boolean; showTimeline: boolean }) {
  const send = useMutation({ mutationFn: (body: z.infer<typeof schema>) => request("/public/contact", { method: "POST", body }) });
  const form = useForm({
    defaultValues: { name: "", email: "", subject: "", message: "", budget: "", timeline: "", website: "" },
    validators: { onSubmit: schema },
    onSubmit: async ({ value, formApi }) => {
      await send.mutateAsync(value).then(() => formApi.reset(), () => undefined);
    },
  });
  const visible = FIELDS.filter((f) => (f.name !== "budget" || showBudget) && (f.name !== "timeline" || showTimeline));
  const errorText = (errors: ({ message?: string } | undefined)[]) => errors[0]?.message;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      {visible.map((f) => (
        <form.Field key={f.name} name={f.name}>
          {(field) => {
            const error = errorText(field.state.meta.errors);
            return (
              <label className="text-sm text-secondary">
                {f.label}
                <input className={input} type={f.type} autoComplete={f.auto} value={field.state.value} aria-invalid={!!error} onBlur={field.handleBlur} onChange={(e) => field.handleChange(e.target.value)} />
                {error && <span className="mt-1 block text-primary">{error}</span>}
              </label>
            );
          }}
        </form.Field>
      ))}
      <form.Field name="message">
        {(field) => {
          const error = errorText(field.state.meta.errors);
          return (
            <label className="text-sm text-secondary sm:col-span-2">
              Pesan
              <textarea className={input} rows={5} value={field.state.value} aria-invalid={!!error} onBlur={field.handleBlur} onChange={(e) => field.handleChange(e.target.value)} />
              {error && <span className="mt-1 block text-primary">{error}</span>}
            </label>
          );
        }}
      </form.Field>
      <form.Field name="website">
        {(field) => (
          <div aria-hidden className="absolute -left-[9999px]">
            <label>
              Website
              <input tabIndex={-1} autoComplete="off" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} />
            </label>
          </div>
        )}
      </form.Field>
      <div className="sm:col-span-2">
        <button type="submit" className={`${solidCta} disabled:opacity-50`} disabled={send.isPending}>
          {send.isPending ? "Mengirim…" : "Kirim Pesan"}
        </button>
        <p role="status" className="mt-3 text-sm">
          {send.isSuccess && "Pesan terkirim. Terima kasih."}
          {send.isError && `Gagal mengirim: ${send.error.message}`}
        </p>
      </div>
    </form>
  );
}
