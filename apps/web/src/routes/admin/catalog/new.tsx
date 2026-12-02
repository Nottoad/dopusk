import { createFileRoute } from "@tanstack/react-router";
import { CatalogAdminFormView } from "../../../features/catalog-admin/CatalogAdminFormView";

export const Route = createFileRoute("/admin/catalog/new")({
  component: CatalogAdminNewRoute,
});

function CatalogAdminNewRoute() {
  return <CatalogAdminFormView mode="create" />;
}
