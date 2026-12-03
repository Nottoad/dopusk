import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ApprovalsView } from "../features/approvals/ApprovalsView";

const approvalsSearchSchema = z.object({
  tab: z.enum(["awaiting", "decided", "no_approver"]).default("awaiting").catch("awaiting"),
});

export const Route = createFileRoute("/approvals")({
  validateSearch: approvalsSearchSchema,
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
