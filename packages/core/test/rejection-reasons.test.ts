import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { REJECTION_REASONS as CONTRACT_REJECTION_REASONS } from "@dopusk/contract";
import type { DopuskDatabase } from "@dopusk/db";
import { createTestDatabase, ManualClock, type TestDatabase } from "@dopusk/testing";
import {
  type Actor,
  type AppError,
  cancelRequest,
  closeGrant,
  createRequest,
  decideRequestItemWithExtension,
  type ErrorCode,
  getTaskStatus,
  listMyGrants,
  listPendingApprovals,
  type OutboxService,
  REJECTION_REASONS,
  type RejectionReason,
  requestExtension,
  requireAdmin,
  requireOwnerOf,
  retryGrant,
  revokeGrant,
  updateAdminSettings,
} from "../src/index";

type UserActor = Extract<Actor, { kind: "user" }>;

interface RefusalCase {
  name: string;
  code: ErrorCode;
  reason: RejectionReason;
  run: () => Promise<unknown>;
}

const unusedOutbox: OutboxService = {
  enqueue: async () => {
    throw new Error("A refused action must not enqueue a task");
  },
};
const notify = async () => {};
const SYSTEM_ACTOR: Actor = { kind: "system", login: "system" };

describe("core refusals carry a reason code", () => {
  let testDb: TestDatabase;
  let db: DopuskDatabase;
  const clock = new ManualClock("2026-07-10T10:00:00.000Z");

  let admin1: UserActor;
  let owner1: UserActor;
  let user1: UserActor;
  let user2: UserActor;

  let ownedEntId: number;
  let otherEntId: number;
  let activeGrantId: number;
  let failedGrantId: number;
  let taskId: string;
  let cancelledItemId: number;
  let notEligibleItemId: number;
  let secondStepItemId: number;
  let closedRequestId: number;

  async function seedUser(login: string, role: "admin" | "user"): Promise<UserActor> {
    const person = await db
      .insertInto("person")
      .values({
        login,
        full_name: login,
        email: `${login}@example.com`,
        kind: "employee",
        status: "active",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("auth_user")
      .values({
        id: `u-${login}`,
        name: login,
        email: `${login}@example.com`,
        role,
        person_id: person.id,
        locale: "en",
      })
      .execute();
    return {
      kind: "user",
      userId: `u-${login}`,
      personId: Number(person.id),
      login,
      role,
      locale: "en",
    };
  }

  async function seedRequest(
    author: UserActor,
    entitlementId: number,
    closedAt: Date | null = null,
  ): Promise<{ requestId: number; itemId: number }> {
    const request = await db
      .insertInto("request")
      .values({
        kind: "access",
        author_id: String(author.personId),
        beneficiary_id: String(author.personId),
        justification: "Test justification",
        created_at: clock.now(),
        closed_at: closedAt,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const item = await db
      .insertInto("request_item")
      .values({
        request_id: request.id,
        entitlement_id: String(entitlementId),
        kind: "grant",
        status: closedAt === null ? "pending" : "cancelled",
        cancel_reason: closedAt === null ? null : "author_cancelled",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { requestId: Number(request.id), itemId: Number(item.id) };
  }

  beforeAll(async () => {
    testDb = await createTestDatabase();
    db = testDb.appDb;

    const system = await db
      .insertInto("target_system")
      .values({ code: "keycloak", name: "Keycloak", connector_type: "keycloak", mark: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();

    admin1 = await seedUser("reason.admin1", "admin");
    owner1 = await seedUser("reason.owner1", "user");
    const owner2 = await seedUser("reason.owner2", "user");
    user1 = await seedUser("reason.user1", "user");
    user2 = await seedUser("reason.user2", "user");

    const seedEnt = async (
      code: string,
      approvalClass: "standard" | "privileged",
      approvalsRequired: 1 | 2 | null,
    ) =>
      Number(
        (
          await db
            .insertInto("entitlement")
            .values({
              system_id: system.id,
              code,
              name: code,
              external_ref: JSON.stringify({ object: `/${code}` }),
              approval_class: approvalClass,
              approvals_required: approvalsRequired,
              is_requestable: true,
            })
            .returning("id")
            .executeTakeFirstOrThrow()
        ).id,
      );
    ownedEntId = await seedEnt("owned", "standard", null);
    otherEntId = await seedEnt("other", "standard", null);
    const twoStepEntId = await seedEnt("two-step", "privileged", 2);

    await db
      .insertInto("entitlement_owner")
      .values([
        { entitlement_id: String(ownedEntId), person_id: String(owner1.personId) },
        { entitlement_id: String(otherEntId), person_id: String(owner2.personId) },
        { entitlement_id: String(twoStepEntId), person_id: String(owner1.personId) },
      ])
      .execute();

    const seedGrant = async (user: UserActor, status: "active" | "failed") =>
      Number(
        (
          await db
            .insertInto("access_grant")
            .values({
              person_id: String(user.personId),
              entitlement_id: String(ownedEntId),
              origin: "import",
              status,
              valid_from: clock.now(),
            })
            .returning("id")
            .executeTakeFirstOrThrow()
        ).id,
      );
    activeGrantId = await seedGrant(user1, "active");
    failedGrantId = await seedGrant(user2, "failed");

    taskId = (
      await db
        .insertInto("outbox_task")
        .values({
          operation: "refresh_snapshot",
          system_id: system.id,
          idempotency_key: "reason-test:refresh",
          status: "queued",
          requested_by: String(user1.personId),
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;

    cancelledItemId = (await seedRequest(user1, ownedEntId, clock.now())).itemId;
    closedRequestId = (await seedRequest(user1, ownedEntId, clock.now())).requestId;
    notEligibleItemId = (await seedRequest(user1, otherEntId)).itemId;
    secondStepItemId = (await seedRequest(user1, twoStepEntId)).itemId;

    await updateAdminSettings(
      db,
      admin1,
      { settings: { requestForOthers: "admins" }, revision: 1 },
      { clock },
    );
    await decideRequestItemWithExtension(
      db,
      admin1,
      secondStepItemId,
      { decision: "approved" },
      { clock, outbox: unusedOutbox, notify },
      notify,
    );
  }, 120_000);

  afterAll(async () => {
    await testDb?.stop();
  }, 60_000);

  const cases: RefusalCase[] = [
    {
      name: "a non-admin on an admin-only action",
      code: "forbidden",
      reason: "admin_required",
      run: async () => requireAdmin(user1),
    },
    {
      name: "a service actor on a user-only action",
      code: "forbidden",
      reason: "session_required",
      run: () => listMyGrants(db, SYSTEM_ACTOR),
    },
    {
      name: "a non-owner on an owner-only action",
      code: "forbidden",
      reason: "owner_required",
      run: () => requireOwnerOf(db, user1, ownedEntId),
    },
    {
      name: "a non-owner reading the approvals queue",
      code: "forbidden",
      reason: "owner_or_admin_required",
      run: () => listPendingApprovals(db, user2, {}, { clock }),
    },
    {
      name: "requesting for another person while the setting is off",
      code: "forbidden",
      reason: "request_for_others_off",
      run: () =>
        createRequest(
          db,
          user1,
          { beneficiaryId: user2.personId, items: [{ entitlementId: ownedEntId }] },
          { clock, notify },
        ),
    },
    {
      name: "deciding an item outside the approver's resources",
      code: "forbidden",
      reason: "not_eligible",
      run: () =>
        decideRequestItemWithExtension(
          db,
          owner1,
          notEligibleItemId,
          { decision: "approved" },
          { clock, outbox: unusedOutbox, notify },
          notify,
        ),
    },
    {
      name: "deciding the second step as the first-step approver",
      code: "forbidden",
      reason: "previous_step_approver",
      run: () =>
        decideRequestItemWithExtension(
          db,
          admin1,
          secondStepItemId,
          { decision: "approved" },
          { clock, outbox: unusedOutbox, notify },
          notify,
        ),
    },
    {
      name: "deciding an item that is no longer pending",
      code: "conflict",
      reason: "item_not_pending",
      run: () =>
        decideRequestItemWithExtension(
          db,
          admin1,
          cancelledItemId,
          { decision: "approved" },
          { clock, outbox: unusedOutbox, notify },
          notify,
        ),
    },
    {
      name: "cancelling a request that is already closed",
      code: "conflict",
      reason: "nothing_to_cancel",
      run: () => cancelRequest(db, user1, closedRequestId, {}, { clock, notify }),
    },
    {
      name: "extending a grant held by someone else",
      code: "forbidden",
      reason: "holder_only",
      run: () =>
        requestExtension(
          db,
          user2,
          activeGrantId,
          { requestedUntil: "2026-12-31T00:00:00.000Z" },
          { clock, notify },
        ),
    },
    {
      name: "retrying a grant that did not fail",
      code: "conflict",
      reason: "not_retryable",
      run: () => retryGrant(db, admin1, activeGrantId, { clock, outbox: unusedOutbox }),
    },
    {
      name: "closing a grant that did not fail",
      code: "conflict",
      reason: "not_failed",
      run: () => closeGrant(db, admin1, activeGrantId, { clock, outbox: unusedOutbox }),
    },
    {
      name: "revoking a grant that is not active",
      code: "conflict",
      reason: "grant_not_active",
      run: () =>
        revokeGrant(
          db,
          admin1,
          failedGrantId,
          { comment: "Cleanup" },
          {
            clock,
            outbox: unusedOutbox,
            notify: async () => {},
          },
        ),
    },
    {
      name: "reading a task started by someone else",
      code: "forbidden",
      reason: "task_requester_only",
      run: () => getTaskStatus(db, user2, taskId),
    },
  ];

  for (const refusal of cases) {
    it(`${refusal.name}: ${refusal.code} with reason ${refusal.reason}`, async () => {
      const error = await refusal.run().then(
        () => {
          throw new Error("Expected the action to be refused");
        },
        (caught: unknown) => caught as AppError,
      );
      expect(error).toMatchObject({
        code: refusal.code,
        details: { reason: refusal.reason },
      });
      expect(REJECTION_REASONS).toContain(refusal.reason);
    });
  }

  it("keeps the rejection reasons of core and contract identical", () => {
    expect([...REJECTION_REASONS]).toEqual([...CONTRACT_REJECTION_REASONS]);
  });
});
