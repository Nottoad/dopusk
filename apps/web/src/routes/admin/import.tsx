import { importGroupsPreviewResponseSchema, paramIdSchema } from "@dopusk/contract";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { CatalogImportView } from "../../features/catalog-import/CatalogImportView";

const entitlementParamSchema = z
  .union([paramIdSchema, z.array(paramIdSchema)])
  .transform((value) => (Array.isArray(value) ? value : [value]))
  .optional()
  .catch(undefined);

const catalogImportSearchSchema = z.object({
  step: z.enum(["groups", "members", "summary"]).default("groups").catch("groups"),
  system: z.string().optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  state: z
    .enum(["all", ...importGroupsPreviewResponseSchema.shape.groups.element.shape.state.options])
    .default("all")
    .catch("all"),
  entitlement: entitlementParamSchema,
  returnTo: z.literal("setup").optional().catch(undefined),
});

export const Route = createFileRoute("/admin/import")({
  validateSearch: catalogImportSearchSchema,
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
