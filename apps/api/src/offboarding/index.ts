import type { AppConfig } from "@dopusk/config";
import type { ContractHandlers } from "@dopusk/contract";
import {
  type Actor,
  type Clock,
  type OffboardingNotifier,
  type OffboardOptions,
  type OutboxService,
  offboardPerson,
  retryOffboarding,
} from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { getAuditCorrelationId } from "../audit";
import { buildConnectorSchemaMap } from "../catalog/schemas";

export interface OffboardingHandlersDeps {
  db: DopuskDatabase;
  config: AppConfig;
  clock: Clock;
  outbox: OutboxService;
  notify?: OffboardingNotifier;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
  secretValues?: readonly string[];
  onAdminStateChanged?: () => Promise<void>;
}

export type OffboardingHandlerKeys = "people.offboard" | "people.offboardRetry";

export function createOffboardingHandlers(
  deps: OffboardingHandlersDeps,
): Pick<ContractHandlers, OffboardingHandlerKeys> {
  const connectorSchemas = buildConnectorSchemaMap(deps.config.systems);
  const options = (): OffboardOptions => ({
    clock: deps.clock,
    correlationId: getAuditCorrelationId(),
    secretValues: deps.secretValues,
    outbox: deps.outbox,
    connectorSchemas,
    ...(deps.notify ? { notify: deps.notify } : {}),
  });

  return {
    "people.offboard": async ({ request, params, body }) => {
      const actor = await deps.resolveRequestActor(request);
      const result = await offboardPerson(deps.db, actor, params.id, body, options());
      await deps.onAdminStateChanged?.();
      return result;
    },
    "people.offboardRetry": async ({ request, params }) => {
      const actor = await deps.resolveRequestActor(request);
      return retryOffboarding(deps.db, actor, params.id, options());
    },
  };
}
