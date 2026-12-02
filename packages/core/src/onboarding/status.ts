import {
  type ConnectorErrorReason,
  connectorErrorReasonSchema,
  type OnboardingAccountStep,
  type RequestDetail,
  type RequestStatus,
} from "@dopusk/contract";
import type { DB, Json } from "@dopusk/db";
import type { Transaction } from "kysely";
import { deriveRequestStatus } from "../catalog/request-status";
import type { RequestRow, RequestsDb } from "../requests/common";

const CONNECTOR_ERROR_REASON_SET: ReadonlySet<string> = new Set(connectorErrorReasonSchema.options);

function isPlainRecord(value: Json | null): value is Record<string, Json | undefined> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function extractConnectorErrorReason(result: Json | null): ConnectorErrorReason {
  if (
    isPlainRecord(result) &&
    typeof result.code === "string" &&
    CONNECTOR_ERROR_REASON_SET.has(result.code)
  ) {
    return result.code as ConnectorErrorReason;
  }
  return "unknown";
}

export async function findLatestOnboardingAccountTask(
  db: RequestsDb,
  personId: string,
  systemId: string,
) {
  return db
    .selectFrom("outbox_task")
    .select(["id", "status", "result", "finished_at"])
    .where("operation", "=", "ensure_account")
    .where("person_id", "=", personId)
    .where("system_id", "=", systemId)
    .where("idempotency_key", "not like", "%:invite")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();
}

export async function resolveOnboardingAccountStep(
  db: RequestsDb,
  request: Pick<RequestRow, "kind" | "beneficiary_id">,
  identitySystemCode: string,
): Promise<OnboardingAccountStep | undefined> {
  if (request.kind !== "onboarding") {
    return undefined;
  }

  const identitySystem = await db
    .selectFrom("target_system")
    .select("id")
    .where("code", "=", identitySystemCode)
    .executeTakeFirst();
  if (!identitySystem) {
    return { status: "awaiting_approval" };
  }

  const [account, latestTask] = await Promise.all([
    db
      .selectFrom("external_account")
      .select(["id", "created_at"])
      .where("system_id", "=", identitySystem.id)
      .where("person_id", "=", request.beneficiary_id)
      .executeTakeFirst(),
    findLatestOnboardingAccountTask(db, request.beneficiary_id, identitySystem.id),
  ]);

  if (account) {
    return {
      status: "created",
      ...(latestTask ? { taskId: Number(latestTask.id) } : {}),
      createdAt: account.created_at.toISOString(),
    };
  }

  if (!latestTask) {
    return { status: "awaiting_approval" };
  }

  if (latestTask.status === "queued") {
    return { status: "creating", taskId: Number(latestTask.id) };
  }

  if (latestTask.status === "done") {
    return {
      status: "created",
      taskId: Number(latestTask.id),
      ...(latestTask.finished_at !== null
        ? { createdAt: latestTask.finished_at.toISOString() }
        : {}),
    };
  }

  return {
    status: "failed",
    taskId: Number(latestTask.id),
    error: extractConnectorErrorReason(latestTask.result),
  };
}

export async function enrichOnboardingRequestDetail(
  db: RequestsDb,
  detail: RequestDetail,
  identitySystemCode: string,
): Promise<RequestDetail> {
  if (detail.kind !== "onboarding") {
    return detail;
  }
  const accountStep = await resolveOnboardingAccountStep(
    db,
    { kind: detail.kind, beneficiary_id: String(detail.beneficiary.id) },
    identitySystemCode,
  );
  return accountStep ? { ...detail, accountStep } : detail;
}

const CLOSED_STATUSES: ReadonlySet<RequestStatus> = new Set(["completed", "rejected", "cancelled"]);

export async function deriveOnboardingRequestStatus(
  trx: Transaction<DB>,
  requestId: string,
  identitySystemCode: string,
  now: Date,
): Promise<void> {
  const request = await trx
    .selectFrom("request")
    .select(["id", "kind", "beneficiary_id", "status"])
    .where("id", "=", requestId)
    .forUpdate()
    .executeTakeFirst();
  if (request?.kind !== "onboarding") {
    return;
  }

  const [items, identitySystem] = await Promise.all([
    trx.selectFrom("request_item").select("status").where("request_id", "=", requestId).execute(),
    trx
      .selectFrom("target_system")
      .select("id")
      .where("code", "=", identitySystemCode)
      .executeTakeFirst(),
  ]);

  let next = deriveRequestStatus(items.map((item) => item.status));
  if (next === undefined) {
    return;
  }

  if (identitySystem) {
    const [account, latestTask] = await Promise.all([
      trx
        .selectFrom("external_account")
        .select("id")
        .where("system_id", "=", identitySystem.id)
        .where("person_id", "=", request.beneficiary_id)
        .executeTakeFirst(),
      findLatestOnboardingAccountTask(trx, request.beneficiary_id, identitySystem.id),
    ]);

    if (!account) {
      if (latestTask?.status === "failed") {
        next = "failed";
      } else if (next === "completed") {
        // Keep onboarding open while the identity account task is still queued.
        next = "in_progress";
      }
    }
  }

  if (next === request.status) {
    return;
  }

  await trx
    .updateTable("request")
    .set({ status: next, closed_at: CLOSED_STATUSES.has(next) ? now : null })
    .where("id", "=", requestId)
    .execute();
}
