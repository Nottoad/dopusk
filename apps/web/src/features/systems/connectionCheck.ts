import { type ConnectorErrorReason, connectorErrorReasonSchema } from "@dopusk/contract";
import { ApiError } from "../../lib/errors";

export function getConnectorError(error: unknown): ConnectorErrorReason {
  if (error instanceof ApiError) {
    return connectorErrorReasonSchema.safeParse(error.reason).data ?? "unknown";
  }
  return "unknown";
}
