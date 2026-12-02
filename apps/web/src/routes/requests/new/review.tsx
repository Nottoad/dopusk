import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { RequestStep3View } from "../../../features/request-form/RequestStep3View";

export const Route = createFileRoute("/requests/new/review")({
  component: RequestNewReviewRoute,
});

function RequestNewReviewRoute() {
  const navigate = useNavigate();

  return (
    <RequestStep3View
      onBackToStep2={() => {
        void navigate({ to: "/requests/new", replace: true });
      }}
      onCreated={(requestId) => {
        void navigate({ href: `/requests/${requestId}`, replace: true });
      }}
    />
  );
}
