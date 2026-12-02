import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ApprovalsView } from "../features/approvals/ApprovalsView";
import type { ApprovalsTab } from "../features/approvals/utils";

export interface ApprovalsSearch {
  tab: ApprovalsTab;
}

const approvalsSearchSchema = z.object({
  tab: z.enum(["awaiting", "decided", "no_approver"]).catch("awaiting"),
});

export const Route = createFileRoute("/approvals")({
  validateSearch: (search: Record<string, unknown>): ApprovalsSearch =>
    approvalsSearchSchema.parse(search),
  component: ApprovalsRoute,
});

function ApprovalsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <ApprovalsView
      tab={search.tab}
      onTabChange={(nextTab) => {
        void navigate({
          search: () => ({ tab: nextTab }),
        });
      }}
    />
  );
}
