import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { BrandMonogram } from "../components/BrandMonogram";
import { meQuery, type AdminUser } from "../components/admin/hooks";
import { Button } from "../components/ui/button";
import { FormError, Input, Labeled } from "../components/ui/form";
import { request } from "../lib/api";
import { SeoHead } from "../lib/seo";

const schema = z.object({ email: z.email("Email tidak valid"), password: z.string().min(1, "Password wajib diisi") });

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useQuery(meQuery);
  const login = useMutation({
    mutationFn: (body: z.infer<typeof schema>) => request<AdminUser>("/auth/login", { method: "POST", body }),
    onSuccess: async (user) => {
      qc.setQueryData(meQuery.queryKey, user);
      await navigate({ to: "/admin" });
    },
  });
  const form = useForm({
    defaultValues: { email: "", password: "" },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      await login.mutateAsync(value).catch(() => undefined);
    },
  });

  // Data sesi lama bisa tersisa saat refetch gagal 401; jangan redirect agar tidak berputar.
  if (me.data && !me.isError) return <Navigate to="/admin" replace />;
  return (
    <main className="flex min-h-svh items-center justify-center p-5">
      <SeoHead title="Login" noindex />
      <form
        noValidate
        className="w-full max-w-sm space-y-4 rounded-md border border-hairline bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <BrandMonogram className="size-12" />
        <h1 className="font-display text-2xl font-semibold">Admin Login</h1>
        {(["email", "password"] as const).map((name) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <Labeled label={name === "email" ? "Email" : "Password"}>
                <Input type={name} autoComplete={name === "email" ? "username" : "current-password"} value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} />
                {field.state.meta.errors[0] && <span className="block">{field.state.meta.errors[0].message}</span>}
              </Labeled>
            )}
          </form.Field>
        ))}
        <FormError message={login.error?.message} />
        <Button type="submit" className="w-full" disabled={login.isPending}>{login.isPending ? "Memeriksa…" : "Masuk"}</Button>
      </form>
    </main>
  );
}
