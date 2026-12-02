import type { AppConfig } from "@dopusk/config";
import type { ContractHandlers } from "@dopusk/contract";
import { type Actor, type Clock, type OutboxService, resendInvite } from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { getAuditCorrelationId } from "../audit";

export {
  createPeopleReadHandlers,
  type PeopleReadHandlerKeys,
  type PeopleReadHandlersDeps,
} from "./read";

export interface PeopleHandlersDeps {
  db: DopuskDatabase;
  config: AppConfig;
  clock: Clock;
  outbox: OutboxService;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
  secretValues?: readonly string[];
}

export type PeopleHandlerKeys = "people.resendInvite";

export function createPeopleHandlers(
  deps: PeopleHandlersDeps,
): Pick<ContractHandlers, PeopleHandlerKeys> {
  return {
    "people.resendInvite": async ({ request, params }) => {
      const actor = await deps.resolveRequestActor(request);
      return resendInvite(deps.db, actor, params.id, {
        config: deps.config,
        outbox: deps.outbox,
        clock: deps.clock,
        correlationId: getAuditCorrelationId(),
        secretValues: deps.secretValues,
      });
    },
  };
}
