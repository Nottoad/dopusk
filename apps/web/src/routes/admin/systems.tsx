import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { SystemsView } from "../../features/shell/SystemsView";

const systemsSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/admin/systems")({
  validateSearch: systemsSearchSchema,
  component: SystemsRoute,
});

function SystemsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <SystemsView
      queryText={search.q ?? ""}
      onQueryChange={(nextQ) =>
        void navigate({
          search: () => ({ q: nextQ }),
          replace: true,
        })
      }
    />
  );
}
