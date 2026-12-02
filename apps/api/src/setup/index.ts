import type { AppConfig } from "@dopusk/config";
import type { ContractHandlers } from "@dopusk/contract";
import { type Actor, type Clock, completeSetup, getSetupState } from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { getAuditCorrelationId } from "../audit";

export interface SetupHandlersDeps {
  db: DopuskDatabase;
  config: AppConfig;
  clock: Clock;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
  secretValues?: readonly string[];
}

export type SetupHandlerKeys = "setup.get" | "setup.complete";

export function createSetupHandlers(
  deps: SetupHandlersDeps,
): Pick<ContractHandlers, SetupHandlerKeys> {
  return {
    "setup.get": async ({ request }) => {
      const actor = await deps.resolveRequestActor(request);
      return getSetupState(deps.db, actor, deps.config, {
        clock: deps.clock,
        secretValues: deps.secretValues,
      });
    },
    "setup.complete": async ({ request }) => {
      const actor = await deps.resolveRequestActor(request);
      return completeSetup(deps.db, actor, deps.config, {
        clock: deps.clock,
        correlationId: getAuditCorrelationId(),
        secretValues: deps.secretValues,
      });
    },
  };
}
