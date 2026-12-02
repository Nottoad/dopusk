import type { ConnectorErrorReason } from "@dopusk/contract";
import type { DB } from "@dopusk/db";
import type { Transaction } from "kysely";
import { resolveApproversForItems } from "../approvals/pool";
import type { Clock } from "../clock";

export type OnboardingNotifierEvent =
  | {
      event: "request.awaiting_approval";
      dedupeKey: string;
      recipients: readonly number[];
      payload: {
        requestId: number;
        resource: string;
        requesterName: string;
        expiresAt: string | null;
        step: 1 | 2;
        totalSteps: 1 | 2;
      };
    }
  | {
      event: "account.failed";
      dedupeKey: string;
      payload: {
        personId: number;
        personName: string;
        systemName: string;
        occurredAt: string;
        reasonCode: ConnectorErrorReason;
      };
    };

export type OnboardingNotifier = (
  trx: Transaction<DB>,
  event: OnboardingNotifierEvent,
) => Promise<unknown>;

export interface NotifiableOnboardingItem {
  id: string;
  entitlementName: string;
  requestedUntil: Date | null;
  stepsTotal: 1 | 2;
}

export async function notifyOnboardingAwaitingApproval(
  trx: Transaction<DB>,
  notify: OnboardingNotifier,
  request: { id: string; requesterName: string },
  items: readonly NotifiableOnboardingItem[],
  clock?: Clock,
): Promise<void> {
  const pools = await resolveApproversForItems(
    trx,
    items.map((item) => Number(item.id)),
    { clock },
  );
  for (const item of items) {
    await notify(trx, {
      event: "request.awaiting_approval",
      dedupeKey: `request.awaiting_approval:${item.id}:1`,
      recipients: pools.get(Number(item.id))?.eligiblePersonIds ?? [],
      payload: {
        requestId: Number(request.id),
        resource: item.entitlementName,
        requesterName: request.requesterName,
        expiresAt: item.requestedUntil === null ? null : item.requestedUntil.toISOString(),
        step: 1,
        totalSteps: item.stepsTotal,
      },
    });
  }
}

export async function notifyOnboardingAccountFailed(
  trx: Transaction<DB>,
  notify: OnboardingNotifier,
  input: {
    personId: number;
    personName: string;
    systemName: string;
    occurredAt: Date;
    reasonCode: ConnectorErrorReason;
    taskId: string | number;
  },
): Promise<void> {
  await notify(trx, {
    event: "account.failed",
    dedupeKey: `account.failed:${input.personId}:${String(input.taskId)}`,
    payload: {
      personId: input.personId,
      personName: input.personName,
      systemName: input.systemName,
      occurredAt: input.occurredAt.toISOString(),
      reasonCode: input.reasonCode,
    },
  });
}
