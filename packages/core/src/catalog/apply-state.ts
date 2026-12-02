import {
  type ApplyState,
  type ConnectorErrorReason,
  connectorErrorReasonSchema,
} from "@dopusk/contract";
import type { Json } from "@dopusk/db";

export function applyStateOf(
  task: { status: string; last_error: string | null; result: Json | null } | undefined,
): { applyState: ApplyState; lastApplyError?: ConnectorErrorReason } {
  if (!task) return { applyState: "imported" };
  const result =
    task.result !== null && typeof task.result === "object" && !Array.isArray(task.result)
      ? task.result
      : undefined;
  if (task.status === "done")
    return { applyState: result?.result === "skipped" ? "not_needed" : "applied" };
  const applyState =
    task.status === "failed" ? "failed" : task.last_error !== null ? "retrying" : "pending";
  const parsed = connectorErrorReasonSchema.safeParse(result?.code);
  return {
    applyState,
    ...(parsed.success
      ? { lastApplyError: parsed.data }
      : result?.kind === "retryable"
        ? { lastApplyError: "system_unavailable" as const }
        : {}),
  };
}
