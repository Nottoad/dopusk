import type { ContractHandlers } from "@dopusk/contract";
import {
  type Actor,
  banUser,
  type Clock,
  grantAdminRole,
  listAdminUsers,
  listUserSessions,
  type RoleNotifier,
  revokeAdminRole,
  revokeUserSessions,
  unbanUser,
} from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { getAuditCorrelationId } from "../audit";

export interface AdminUserHandlersDeps {
  db: DopuskDatabase;
  clock: Clock;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
  secretValues?: readonly string[];
  notify?: RoleNotifier;
  onAdminStateChanged?: () => Promise<void>;
}

export type AdminUserHandlerKeys =
  | "adminUsers.list"
  | "adminUsers.sessions"
  | "adminUsers.grantAdmin"
  | "adminUsers.revokeAdmin"
  | "adminUsers.ban"
  | "adminUsers.unban"
  | "adminUsers.revokeSessions";

export function createAdminUserHandlers(
  deps: AdminUserHandlersDeps,
): Pick<ContractHandlers, AdminUserHandlerKeys> {
  const mutationOptions = () => ({
    clock: deps.clock,
    correlationId: getAuditCorrelationId(),
    secretValues: deps.secretValues,
    ...(deps.notify ? { notify: deps.notify } : {}),
  });

  return {
    "adminUsers.list": async ({ request, query }) => {
      const actor = await deps.resolveRequestActor(request);
      return listAdminUsers(deps.db, actor, query, deps.clock);
    },
    "adminUsers.sessions": async ({ request, params }) => {
      const actor = await deps.resolveRequestActor(request);
      return listUserSessions(deps.db, actor, params.id);
    },
    "adminUsers.grantAdmin": async ({ request, params }) => {
      const actor = await deps.resolveRequestActor(request);
      const user = await grantAdminRole(deps.db, actor, params.id, mutationOptions());
      await deps.onAdminStateChanged?.();
      return user;
    },
    "adminUsers.revokeAdmin": async ({ request, params }) => {
      const actor = await deps.resolveRequestActor(request);
      const user = await revokeAdminRole(deps.db, actor, params.id, mutationOptions());
      await deps.onAdminStateChanged?.();
      return user;
    },
    "adminUsers.ban": async ({ request, params, body }) => {
      const actor = await deps.resolveRequestActor(request);
      const user = await banUser(deps.db, actor, params.id, body, mutationOptions());
      await deps.onAdminStateChanged?.();
      return user;
    },
    "adminUsers.unban": async ({ request, params, body }) => {
      const actor = await deps.resolveRequestActor(request);
      const user = await unbanUser(deps.db, actor, params.id, body, mutationOptions());
      await deps.onAdminStateChanged?.();
      return user;
    },
    "adminUsers.revokeSessions": async ({ request, params }) => {
      const actor = await deps.resolveRequestActor(request);
      return revokeUserSessions(deps.db, actor, params.id, mutationOptions());
    },
  };
}
