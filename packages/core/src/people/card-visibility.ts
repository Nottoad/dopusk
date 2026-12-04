import type { AdminSettings } from "@dopusk/contract";
import { resolveApproversForItems } from "../approvals/pool";
import type { Clock } from "../clock";
import type { RequestsDb } from "../requests/common";

export function personCardsArePublic(settings: AdminSettings): boolean {
  return settings.accessVisibility === "all" && settings.requestVisibility === "all";
}

export async function hasRequestApprovalStep(
  db: RequestsDb,
  approverId: number,
  scope: { requestId: string } | { personId: string },
  clock?: Clock,
): Promise<boolean> {
  const pid = String(approverId);
  let candidates = db
    .selectFrom("request")
    .innerJoin("request_item", "request_item.request_id", "request.id")
    .leftJoin("approval", (join) =>
      join
        .onRef("approval.request_item_id", "=", "request_item.id")
        .on("approval.approver_id", "=", pid),
    )
    .select(["request_item.id as item_id", "approval.id as approval_id"])
    // An automatic owner approval is recorded under the requester.
    .where("request.author_id", "!=", pid)
    .where("request.beneficiary_id", "!=", pid)
    .where((eb) =>
      eb.or([
        eb("approval.id", "is not", null),
        eb.and([eb("request.closed_at", "is", null), eb("request_item.status", "=", "pending")]),
      ]),
    );
  if ("requestId" in scope) {
    candidates = candidates.where("request.id", "=", scope.requestId);
  } else {
    const { personId } = scope;
    candidates = candidates.where((eb) =>
      eb.or([eb("request.author_id", "=", personId), eb("request.beneficiary_id", "=", personId)]),
    );
  }

  const rows = await candidates.execute();
  if (rows.some((row) => row.approval_id !== null)) return true;

  const pending = await resolveApproversForItems(
    db,
    rows.map((row) => Number(row.item_id)),
    { clock },
  );
  return [...pending.values()].some(
    ({ step, eligiblePersonIds }) => step !== undefined && eligiblePersonIds.includes(approverId),
  );
}
