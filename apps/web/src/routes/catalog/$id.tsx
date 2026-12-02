import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import {
  type ResourceCardTab,
  ResourceCardView,
} from "../../features/resource-card/ResourceCardView";
import { NotFoundState } from "../../features/shell/StateScreens";

export interface ResourceCardSearch {
  tab?: ResourceCardTab;
}

const resourceCardSearchSchema = z.object({
  tab: z.enum(["holders", "requests", "drift", "history", "edit"]).optional().catch(undefined),
});

export const Route = createFileRoute("/catalog/$id")({
  validateSearch: (search: Record<string, unknown>): ResourceCardSearch =>
    resourceCardSearchSchema.parse(search),
  component: ResourceCardRoute,
});

function ResourceCardRoute() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const numericId = Number(id);

  if (!Number.isInteger(numericId) || numericId <= 0) {
    return <NotFoundState />;
  }

  return (
    <ResourceCardView
      entitlementId={numericId}
      tab={search.tab ?? "holders"}
      onTabChange={(nextTab) =>
        void navigate({
          search: (prev) => ({ ...prev, tab: nextTab }),
        })
      }
    />
  );
}
