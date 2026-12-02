import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { OnboardingView } from "../features/onboarding/OnboardingView";

export interface OnboardingSearch {
  panel?: "catalog" | "sessions";
}

const onboardingSearchSchema = z.object({
  panel: z.enum(["catalog", "sessions"]).optional().catch(undefined),
});

export const Route = createFileRoute("/onboarding")({
  validateSearch: (search: Record<string, unknown>): OnboardingSearch =>
    onboardingSearchSchema.parse(search),
  component: OnboardingRoute,
});

function OnboardingRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <OnboardingView
      catalogPanelOpen={search.panel === "catalog"}
      onCatalogPanelChange={(open) => {
        void navigate({
          search: (prev) => ({ ...prev, panel: open ? "catalog" : undefined }),
        });
      }}
      onCreated={(requestId) => {
        void navigate({
          to: "/requests/$id",
          params: { id: String(requestId) },
        });
      }}
    />
  );
}
