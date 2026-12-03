import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { SetupView } from "../../features/setup/SetupView";
import { SETUP_STEPS } from "../../features/setup/setupModel";

const setupSearchSchema = z.object({
  step: z.enum(SETUP_STEPS).default("sign-in").catch("sign-in"),
});

export const Route = createFileRoute("/admin/setup")({
  validateSearch: setupSearchSchema,
  component: SetupRoute,
});

function SetupRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <SetupView step={search.step} onStepChange={(step) => void navigate({ search: { step } })} />
  );
}
