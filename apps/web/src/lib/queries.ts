import { queryOptions } from "@tanstack/react-query";
import { request, type Bootstrap, type PageWithSections, type Project } from "./api";

export const bootstrapQuery = queryOptions({
  queryKey: ["public", "bootstrap"],
  queryFn: ({ signal }) => request<Bootstrap>("/public/site/bootstrap", { signal }),
  staleTime: 60_000,
});

export const pageQuery = (slug: string) =>
  queryOptions({
    queryKey: ["public", "page", slug],
    queryFn: ({ signal }) => request<PageWithSections>(`/public/pages/${encodeURIComponent(slug)}`, { signal }),
  });

export const projectsQuery = queryOptions({
  queryKey: ["public", "projects"],
  queryFn: ({ signal }) => request<Project[]>("/public/projects?limit=100", { signal }),
});

export const projectQuery = (slug: string) =>
  queryOptions({
    queryKey: ["public", "project", slug],
    queryFn: ({ signal }) => request<Project>(`/public/projects/${encodeURIComponent(slug)}`, { signal }),
  });
