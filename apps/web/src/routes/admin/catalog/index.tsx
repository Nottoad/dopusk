import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import {
  type CatalogAdminFilters,
  CatalogAdminListView,
} from "../../../features/catalog-admin/CatalogAdminListView";

const optionalBoolParam = z
  .union([z.boolean(), z.literal("true"), z.literal("1")])
  .transform((val) => val === true || val === "true" || val === "1")
  .optional()
  .catch(undefined);

const catalogAdminSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  system: z.string().optional().catch(undefined),
  draft: optionalBoolParam,
  notRequestable: optionalBoolParam,
  noOwners: optionalBoolParam,
  noDescription: optionalBoolParam,
  notApplied: optionalBoolParam,
  retired: optionalBoolParam,
});

export const Route = createFileRoute("/admin/catalog/")({
  validateSearch: (search: Record<string, unknown>): CatalogAdminFilters =>
    catalogAdminSearchSchema.parse(search),
  component: CatalogAdminIndexRoute,
});

function CatalogAdminIndexRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <CatalogAdminListView
      filters={search}
      onFiltersChange={(next, replace = false) =>
        void navigate({
          search: () => ({
            q: next.q || undefined,
            system: next.system || undefined,
            draft: next.draft ? true : undefined,
            notRequestable: next.notRequestable ? true : undefined,
            noOwners: next.noOwners ? true : undefined,
            noDescription: next.noDescription ? true : undefined,
            notApplied: next.notApplied ? true : undefined,
            retired: next.retired ? true : undefined,
          }),
          replace,
        })
      }
    />
  );
}
