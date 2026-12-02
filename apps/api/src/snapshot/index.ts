import type { AppConfig } from "@dopusk/config";
import type { ContractHandlers } from "@dopusk/contract";
import { type Actor, listAdminSystems, listSnapshotObjects } from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";

export interface SnapshotHandlersDeps {
  db: DopuskDatabase;
  config: AppConfig;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
  secretValues?: readonly string[];
}

export type SnapshotHandlerKeys = "adminSystems.list" | "adminSystems.objects";

export function createSnapshotHandlers(
  deps: SnapshotHandlersDeps,
): Pick<ContractHandlers, SnapshotHandlerKeys> {
  return {
    "adminSystems.list": async ({ request }) => {
      const actor = await deps.resolveRequestActor(request);
      return listAdminSystems(deps.db, actor, deps.config, deps.secretValues);
    },
    "adminSystems.objects": async ({ request, params, query }) => {
      const actor = await deps.resolveRequestActor(request);
      return listSnapshotObjects(deps.db, actor, params.code, query, deps.config);
    },
  };
}
