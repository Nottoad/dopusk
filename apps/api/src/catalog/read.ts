import type { AppConfig } from "@dopusk/config";
import type { ContractHandlers } from "@dopusk/contract";
import {
  type Actor,
  type Clock,
  getCatalogItem,
  getEntitlementDetail,
  listAdminCatalog,
  listCatalog,
  setEntitlementOwners,
  setSystemOwners,
} from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { getAuditCorrelationId } from "../audit";

export interface CatalogReadHandlersDeps {
  db: DopuskDatabase;
  config: AppConfig;
  clock: Clock;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
  secretValues?: readonly string[];
}

export type CatalogReadHandlerKeys =
  | "adminCatalog.list"
  | "adminEntitlements.get"
  | "adminEntitlements.setOwners"
  | "adminSystems.setOwners"
  | "catalog.get"
  | "catalog.list";

export function createCatalogReadHandlers(
  deps: CatalogReadHandlersDeps,
): Pick<ContractHandlers, CatalogReadHandlerKeys> {
  const readOptions = { config: deps.config };
  const mutationOptions = () => ({
    clock: deps.clock,
    correlationId: getAuditCorrelationId(),
    secretValues: deps.secretValues,
  });

  return {
    "catalog.list": async ({ request, query }) =>
      listCatalog(deps.db, await deps.resolveRequestActor(request), query),
    "catalog.get": async ({ request, params }) =>
      getCatalogItem(deps.db, await deps.resolveRequestActor(request), params.id, readOptions),
    "adminCatalog.list": async ({ request, query }) =>
      listAdminCatalog(deps.db, await deps.resolveRequestActor(request), query, readOptions),
    "adminEntitlements.get": async ({ request, params }) =>
      getEntitlementDetail(
        deps.db,
        await deps.resolveRequestActor(request),
        params.id,
        readOptions,
      ),
    "adminEntitlements.setOwners": async ({ request, params, body }) =>
      setEntitlementOwners(
        deps.db,
        await deps.resolveRequestActor(request),
        params.id,
        body,
        mutationOptions(),
      ),
    "adminSystems.setOwners": async ({ request, params, body }) =>
      setSystemOwners(
        deps.db,
        await deps.resolveRequestActor(request),
        params.code,
        body,
        mutationOptions(),
      ),
  };
}
