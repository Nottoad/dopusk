import { redactSecrets } from "@dopusk/config";
import { type Connector, ConnectorError } from "@dopusk/connector-kit";
import { type OutboxHandlerContext, TaskError } from "@dopusk/core";
import { classifyConnectorFailureKind, recordConnectorError } from "../metrics";

export interface SystemConnectorDeps {
  resolveConnector: (systemCode: string) => Connector;
  secretValues?: readonly string[];
}

export function toTaskError(
  error: unknown,
  secretValues: readonly string[],
  systemCode?: string,
): never {
  if (systemCode !== undefined) {
    recordConnectorError(systemCode, classifyConnectorFailureKind(error));
  }
  if (error instanceof TaskError) {
    throw error;
  }
  if (error instanceof ConnectorError) {
    throw new TaskError(error.kind, redactSecrets(error.message, secretValues), {
      code: error.reason,
      cause: error,
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  throw new TaskError("retryable", redactSecrets(message, secretValues), { cause: error });
}

export async function resolveSystemAndConnector(
  ctx: OutboxHandlerContext,
  systemId: string,
  deps: SystemConnectorDeps,
): Promise<{ systemId: string; systemCode: string; connector: Connector }> {
  const system = await ctx.db
    .selectFrom("target_system")
    .select(["id", "code"])
    .where("id", "=", systemId)
    .executeTakeFirst();

  if (!system) {
    throw new TaskError("permanent", `Target system ${systemId} not found`, { code: "unknown" });
  }

  let connector: Connector;
  try {
    connector = deps.resolveConnector(system.code);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new TaskError("permanent", redactSecrets(msg, deps.secretValues ?? []), {
      code: "unknown",
      cause: error,
    });
  }

  return { systemId: system.id, systemCode: system.code, connector };
}
