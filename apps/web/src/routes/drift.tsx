import { driftKindSchema } from "@dopusk/contract";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { DriftView } from "../features/drift/DriftView";
import type { DriftFilters } from "../features/drift/driftHelpers";

const driftSearchSchema = z.object({
  tab: z.enum(["drift", "closed", "runs"]).optional().catch(undefined),
  system: z.string().optional().catch(undefined),
  kind: driftKindSchema.optional().catch(undefined),
  entitlement: z.coerce.number().int().positive().optional().catch(undefined),
  q: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/drift")({
  validateSearch: (search: Record<string, unknown>): Partial<DriftFilters> =>
    driftSearchSchema.parse(search),
  component: DriftRoute,
});

function DriftRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const filters: DriftFilters = {
    tab: search.tab ?? "drift",
    system: search.system,
    kind: search.kind,
    entitlement: search.entitlement,
    q: search.q,
  };

  return (
    <DriftView
      filters={filters}
      onFiltersChange={(next, replace = false) =>
        void navigate({
          search: () => ({
            tab: next.tab === "drift" ? undefined : next.tab,
            system: next.system || undefined,
            kind: next.kind || undefined,
            entitlement: next.entitlement,
            q: next.q || undefined,
          }),
          replace,
        })
      }
    />
  );
}
