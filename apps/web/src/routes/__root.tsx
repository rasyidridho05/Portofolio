import { createRootRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { PublicShell } from "../components/public/PublicShell";

function Root() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return /^\/(admin|login)(\/|$)/.test(path) ? <Outlet /> : <PublicShell />;
}

export const Route = createRootRoute({ component: Root, notFoundComponent: () => null });
