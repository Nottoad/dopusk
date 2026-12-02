import { ROUTES } from "@dopusk/contract";
import { type Actor, requireAdmin } from "@dopusk/core";

interface AdminRoute {
  method: string;
  path: RegExp;
}

const ADMIN_ROUTES: AdminRoute[] = Object.values(ROUTES)
  .filter((route) => route.access === "admin")
  .map((route) => ({
    method: route.method,
    path: new RegExp(`^${route.path.replace(/:[^/]+/g, "[^/]+")}/?$`),
  }));

// Elysia parses and validates the request before any route hook runs, so the role of an
// admin-only route is checked here, ahead of routing; handlers still enforce it themselves.
export function requireRouteRole(request: Request, actor: Actor): void {
  const method = request.method === "HEAD" ? "GET" : request.method;
  const { pathname } = new URL(request.url);
  if (ADMIN_ROUTES.some((route) => route.method === method && route.path.test(pathname))) {
    requireAdmin(actor);
  }
}
