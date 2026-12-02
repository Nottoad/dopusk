import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { SetupView } from "../../features/setup/SetupView";
import { SETUP_STEPS, type SetupStep } from "../../features/setup/setupModel";

export interface SetupSearch {
  step: SetupStep;
}

const setupSearchSchema = z.object({
  step: z.enum(SETUP_STEPS).catch("sign-in"),
});

export const Route = createFileRoute("/admin/setup")({
  validateSearch: (search: Record<string, unknown>): SetupSearch => setupSearchSchema.parse(search),
  component: SetupRoute,
});

function SetupRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <SetupView step={search.step} onStepChange={(step) => void navigate({ search: { step } })} />
  );
}
