import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, request, type Bootstrap, type ContentStatus, type MediaAsset, type Page, type PageWithSections, type Project, type Settings } from "../../lib/api";
import { bootstrapQuery } from "../../lib/queries";

export interface AdminUser { id: string; email: string; full_name: string; role: string }
export interface Stats { pages_published: number; pages_draft: number; projects_total: number; messages_unread: number; media_count: number; media_bytes: number }
export interface Message {
  id: string;
  sender_name: string;
  sender_email: string;
  subject: string | null;
  message: string;
  status: "unread" | "read" | "archived";
  created_at: string;
}
export const STATUSES: ContentStatus[] = ["draft", "published", "archived"];

const get = <T,>(key: string[], path: string) =>
  queryOptions({ queryKey: ["admin", ...key], queryFn: ({ signal }) => request<T>(`/admin${path}`, { signal }) });

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: ({ signal }) => request<AdminUser>("/auth/me", { signal }), retry: false, staleTime: 60_000 });
export const statsQuery = get<Stats>(["stats"], "/dashboard/stats");
export const pagesQuery = get<Page[]>(["pages"], "/pages");
export const pageDetailQuery = (id: string) => get<PageWithSections>(["page", id], `/pages/${id}`);
export const adminProjectsQuery = get<Project[]>(["projects"], "/projects");
export const mediaQuery = get<MediaAsset[]>(["media"], "/media");
export const messagesQuery = get<Message[]>(["messages"], "/messages");
export const settingsQuery = get<Settings>(["settings"], "/settings");

/** Mutasi admin: toast, lalu segarkan cache admin dan publik (termasuk cache HTTP bootstrap). */
export function useAdminMutation<TInput, TOutput>(fn: (input: TInput) => Promise<TOutput>, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      if (success) toast.success(success);
      await qc.invalidateQueries({ queryKey: ["admin"] });
      qc.removeQueries({ queryKey: ["public"] });
      const fresh = await request<Bootstrap>("/public/site/bootstrap", { cache: "reload" }).catch(() => null);
      if (fresh) qc.setQueryData(bootstrapQuery.queryKey, fresh);
    },
    onError: (error) => {
      toast.error(error.message);
      if (error instanceof ApiError && error.status === 401) void qc.resetQueries({ queryKey: ["me"] });
    },
  });
}
