import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import {
  type MyAccessFilter,
  type MyAccessTab,
  MyAccessView,
} from "../features/my-access/MyAccessView";
import { useSetupAutoOpen } from "../features/setup/useSetupAutoOpen";

export interface MyAccessSearch {
  tab?: MyAccessTab;
  q?: string;
  filter?: MyAccessFilter;
  extend?: number;
}

const myAccessSearchSchema = z.object({
  tab: z.enum(["active", "history"]).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  filter: z.enum(["all", "expiring", "privileged"]).optional().catch(undefined),
  extend: z.coerce.number().int().positive().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): MyAccessSearch =>
    myAccessSearchSchema.parse(search),
  component: MyAccessRoute,
});

function MyAccessRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  useSetupAutoOpen(search);

  return (
    <MyAccessView
      tab={search.tab ?? "active"}
      queryText={search.q ?? ""}
      filter={search.filter ?? "all"}
      extendGrantId={search.extend}
      onTabChange={(nextTab) =>
        void navigate({
          search: (prev) => ({ ...prev, tab: nextTab }),
        })
      }
      onQueryChange={(nextQ) =>
        void navigate({
          search: (prev) => ({ ...prev, q: nextQ }),
          replace: true,
        })
      }
      onFilterChange={(nextFilter) =>
        void navigate({
          search: (prev) => ({ ...prev, filter: nextFilter }),
        })
      }
      onExtendGrantIdChange={(nextExtend) =>
        void navigate({
          search: (prev) => ({ ...prev, extend: nextExtend }),
          replace: true,
        })
      }
    />
  );
}
