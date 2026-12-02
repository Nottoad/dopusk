import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import type { ImportSearchParams } from "../../features/catalog-import/CatalogImportShared";
import { CatalogImportView } from "../../features/catalog-import/CatalogImportView";

const entitlementParamSchema = z
  .union([z.coerce.number().int().positive(), z.array(z.coerce.number().int().positive())])
  .transform((value) => (Array.isArray(value) ? value : [value]))
  .optional()
  .catch(undefined);

const catalogImportSearchSchema = z.object({
  step: z.enum(["groups", "members", "summary"]).catch("groups"),
  system: z.string().optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  state: z.enum(["all", "new", "exists", "excluded"]).catch("all"),
  entitlement: entitlementParamSchema,
  returnTo: z.literal("setup").optional().catch(undefined),
});

export const Route = createFileRoute("/admin/import")({
  validateSearch: (search: Record<string, unknown>): ImportSearchParams =>
    catalogImportSearchSchema.parse(search),
  component: CatalogImportRoute,
});

function CatalogImportRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <CatalogImportView
      search={search}
      onSearchChange={(next, replace = false) =>
        void navigate({
          search: (prev) => {
            const merged = { ...prev, ...next };
            return {
              step: merged.step,
              system: merged.system || undefined,
              q: merged.q || undefined,
              state: merged.state === "all" ? "all" : merged.state,
              entitlement:
                merged.entitlement && merged.entitlement.length > 0
                  ? merged.entitlement
                  : undefined,
              returnTo: merged.returnTo,
            };
          },
          replace,
        })
      }
    />
  );
}
