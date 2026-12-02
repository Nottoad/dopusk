import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { RequestStep2View } from "../../../features/request-form/RequestStep2View";

export const Route = createFileRoute("/requests/new/")({
  component: RequestNewRoute,
});

function RequestNewRoute() {
  const navigate = useNavigate();

  return (
    <RequestStep2View
      onBackToCatalog={() => {
        void navigate({ to: "/catalog", search: { panel: "cart" } });
      }}
      onProceedToReview={() => {
        void navigate({ to: "/requests/new/review", replace: true });
      }}
    />
  );
}
