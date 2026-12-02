import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MetricsView } from "../../features/metrics/MetricsView";
import { type MetricsSearch, parseMetricsSearch } from "../../features/metrics/metricsFormat";

export const Route = createFileRoute("/admin/metrics")({
  validateSearch: (search: Record<string, unknown>): MetricsSearch => parseMetricsSearch(search),
  component: AdminMetricsRoute,
});

function AdminMetricsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <MetricsView
      search={search}
      onSearchChange={(next, options) =>
        void navigate({
          search: () => next,
          replace: options?.replace ?? false,
        })
      }
      onReset={() =>
        void navigate({
          search: () => ({}),
        })
      }
    />
  );
}
