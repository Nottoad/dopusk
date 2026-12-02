import type { ContractHandlers } from "@dopusk/contract";
import { type Actor, getTaskStatus } from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";

export interface TaskHandlersDeps {
  db: DopuskDatabase;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
}

export type TaskHandlerKeys = "tasks.get";

export function createTaskHandlers(
  deps: TaskHandlersDeps,
): Pick<ContractHandlers, TaskHandlerKeys> {
  return {
    "tasks.get": async ({ request, params }) => {
      const actor = await deps.resolveRequestActor(request);
      return getTaskStatus(deps.db, actor, params.id);
    },
  };
}
