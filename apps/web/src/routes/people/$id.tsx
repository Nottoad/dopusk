import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { PersonCardView, type PersonTab } from "../../features/people/PersonCardView";

export interface PersonCardSearch {
  tab?: PersonTab;
}

const personCardSearchSchema = z.object({
  tab: z
    .enum(["access", "history", "owns", "accounts", "sign-in", "offboarding"])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/people/$id")({
  validateSearch: (search: Record<string, unknown>): PersonCardSearch =>
    personCardSearchSchema.parse(search),
  component: PersonCardRoute,
});

function PersonCardRoute() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const parsedId = /^\d+$/.test(id) ? Number(id) : NaN;
  const activeTab: PersonTab = search.tab ?? "access";

  return (
    <PersonCardView
      personId={parsedId}
      tab={activeTab}
      onTabChange={(nextTab) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            tab: nextTab === "access" ? undefined : nextTab,
          }),
        })
      }
    />
  );
}
