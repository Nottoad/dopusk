import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { CatalogView, type CatalogViewSearchState } from "../../features/catalog/CatalogView";

export interface CatalogSearch {
  q?: string;
  system?: string;
  hideOwned?: boolean;
  for?: number;
  panel?: "cart" | "holders" | "sessions";
  holdersId?: number;
  cursor?: string;
}

const catalogSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  system: z.string().optional().catch(undefined),
  hideOwned: z
    .preprocess((val) => {
      if (val === true || val === "true") return true;
      return undefined;
    }, z.boolean().optional())
    .catch(undefined),
  for: z.coerce.number().int().positive().optional().catch(undefined),
  panel: z.enum(["cart", "holders", "sessions"]).optional().catch(undefined),
  holdersId: z.coerce.number().int().positive().optional().catch(undefined),
  cursor: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/catalog/")({
  validateSearch: (search: Record<string, unknown>): CatalogSearch =>
    catalogSearchSchema.parse(search),
  component: CatalogRoute,
});

function CatalogRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleUpdateSearch = (
    updater: (prev: CatalogViewSearchState) => CatalogViewSearchState,
    options?: { replace?: boolean },
  ) => {
    void navigate({
      search: (prev) => {
        const next = updater({
          ...prev,
          panel: prev.panel === "sessions" ? undefined : prev.panel,
        });
        return {
          ...next,
          panel: prev.panel === "sessions" && !next.panel ? "sessions" : next.panel,
        };
      },
      replace: options?.replace,
    });
  };

  return (
    <CatalogView
      search={{ ...search, panel: search.panel === "sessions" ? undefined : search.panel }}
      onUpdateSearch={handleUpdateSearch}
      onNavigateStep2={() => {
        void navigate({ to: "/requests/new" });
      }}
    />
  );
}
