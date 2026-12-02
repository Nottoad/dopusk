import { createFileRoute } from "@tanstack/react-router";
import { RequestDetailView } from "../../features/requests/RequestDetailView";

export const Route = createFileRoute("/requests/$id")({
  component: RequestDetailRoute,
});

function RequestDetailRoute() {
  const { id } = Route.useParams();
  const parsedId = Number(id);

  return <RequestDetailView requestId={parsedId} />;
}
