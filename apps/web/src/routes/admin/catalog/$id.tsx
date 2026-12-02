import { createFileRoute } from "@tanstack/react-router";
import { CatalogAdminFormView } from "../../../features/catalog-admin/CatalogAdminFormView";
import { NotFoundState } from "../../../features/shell/StateScreens";

export const Route = createFileRoute("/admin/catalog/$id")({
  component: CatalogAdminEditRoute,
});

function CatalogAdminEditRoute() {
  const { id } = Route.useParams();
  const numericId = Number(id);

  if (!Number.isInteger(numericId) || numericId <= 0) {
    return <NotFoundState />;
  }

  return <CatalogAdminFormView mode="edit" entitlementId={numericId} />;
}
