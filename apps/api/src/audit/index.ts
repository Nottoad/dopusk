import type { ContractHandlers } from "@dopusk/contract";
import { type Actor, listAuditEvents } from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";

export {
  getAuditCorrelationId,
  resolveAuditCorrelationUuid,
  runWithAuditCorrelation,
} from "./correlation";

export interface AuditHandlersDeps {
  db: DopuskDatabase;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
}

export function createAuditHandlers(deps: AuditHandlersDeps): Pick<ContractHandlers, "audit.list"> {
  return {
    "audit.list": async ({ request, query }) => {
      const actor = await deps.resolveRequestActor(request);
      return listAuditEvents(deps.db, actor, query);
    },
  };
}
