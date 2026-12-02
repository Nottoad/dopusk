import type { AppConfig } from "@dopusk/config";
import type { ContractHandlers } from "@dopusk/contract";
import {
  type Actor,
  applyGroupImport,
  type CatalogImportOptions,
  type Clock,
  previewGroupImport,
} from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { getAuditCorrelationId } from "../audit";
import { buildConnectorSchemaMap } from "../catalog/schemas";

export interface CatalogImportHandlersDeps {
  db: DopuskDatabase;
  config: AppConfig;
  clock: Clock;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
  secretValues?: readonly string[];
}

export type CatalogImportHandlerKeys = "import.groupsPreview" | "import.groupsApply";

export function createCatalogImportHandlers(
  deps: CatalogImportHandlersDeps,
): Pick<ContractHandlers, CatalogImportHandlerKeys> {
  const schemas = buildConnectorSchemaMap(deps.config.systems);
  const options = (): CatalogImportOptions => ({
    config: deps.config,
    schemas,
    clock: deps.clock,
    correlationId: getAuditCorrelationId(),
    secretValues: deps.secretValues,
  });

  return {
    "import.groupsPreview": async ({ request, query }) => {
      const actor = await deps.resolveRequestActor(request);
      return previewGroupImport(deps.db, actor, query.system, options());
    },
    "import.groupsApply": async ({ request, body }) => {
      const actor = await deps.resolveRequestActor(request);
      return applyGroupImport(deps.db, actor, body, options());
    },
  };
}
