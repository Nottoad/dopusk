import {
  type ConnectorErrorReason,
  connectorErrorReasonSchema,
  type TaskResponse,
} from "@dopusk/contract";
import { ApiError } from "../../lib/errors";

export function getConnectorError(error: unknown): ConnectorErrorReason {
  if (error instanceof ApiError) {
    return connectorErrorReasonSchema.safeParse(error.reason).data ?? "unknown";
  }
  return "unknown";
}

export function getConnectionCheckError(task: TaskResponse): ConnectorErrorReason | undefined {
  if (task.error) return task.error;

  const result = task.result;
  if (result?.reachable === false) return "system_unavailable";
  if (Array.isArray(result?.missingPermissions) && result.missingPermissions.length > 0) {
    return "system_denied";
  }
  if (result?.ok === false) return "unknown";
  return undefined;
}
