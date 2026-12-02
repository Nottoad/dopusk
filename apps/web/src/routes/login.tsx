import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { LoginView } from "../features/shell/LoginView";

const loginSearchSchema = z.object({
  returnTo: z.string().optional().catch(undefined),
  reason: z.string().optional().catch(undefined),
  error: z.string().optional().catch(undefined),
  expired: z
    .union([z.boolean(), z.literal("1"), z.literal("true")])
    .transform((val) => val === true || val === "1" || val === "true")
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/login")({
  validateSearch: loginSearchSchema,
  component: LoginRoute,
});

function LoginRoute() {
  const { productName } = Route.useRouteContext();
  const search = Route.useSearch();

  return (
    <LoginView
      productName={productName}
      returnTo={search.returnTo}
      reason={search.reason ?? search.error}
      expired={search.expired}
    />
  );
}
