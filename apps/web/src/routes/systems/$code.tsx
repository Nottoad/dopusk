import { createFileRoute } from "@tanstack/react-router";
import { SystemDetailView } from "../../features/settings/SystemDetailView";

export const Route = createFileRoute("/systems/$code")({
  component: SystemDetailRoute,
});

function SystemDetailRoute() {
  const { code } = Route.useParams();
  return <SystemDetailView key={code} code={code} />;
}
