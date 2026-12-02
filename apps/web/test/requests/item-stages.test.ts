import {
  createPersonSummary,
  createRequestDetail,
  createRequestItemDetail,
  createSecondPersonSummary,
} from "@dopusk/contract/testing";
import { createTranslator, getReasonText } from "@dopusk/i18n";
import { describe, expect, it } from "vitest";
import { buildItemStages } from "../../src/features/requests/itemStages";

const t = createTranslator("en");
const approver = createSecondPersonSummary();
const requester = createPersonSummary();
const submittedAt = "2026-11-27T12:30:00Z";
const approvedAt = "2026-11-27T12:40:00Z";
const finishedAt = "2026-11-27T12:41:00Z";
const request = createRequestDetail({ author: requester, beneficiary: requester });

describe("request item stages", () => {
  it("uses timeline actors and times for a decision and the following waiting step", () => {
    const item = createRequestItemDetail({
      stepsTotal: 2,
      decisions: [],
      timeline: [
        { stage: "submitted", actor: approver, at: submittedAt },
        { stage: "approved", step: 1, actor: requester, at: approvedAt },
        {
          stage: "awaiting_approval",
          step: 2,
          stepsTotal: 2,
          approvers: { kind: "admins", people: [approver] },
        },
      ],
    });

    const result = buildItemStages(item, request, "en", t, "myAccess");

    expect(result.stages).toMatchObject([
      { id: "submitted", at: submittedAt, detail: `${approver.fullName} → ${requester.fullName}` },
      {
        id: "approval",
        state: "waiting",
        steps: [
          { label: t("requests.stageStep", { step: 1 }), at: approvedAt },
          {
            label: t("requests.stageStep", { step: 2 }),
            detail: `${t("requests.waitingForAdmins")} · ${approver.fullName}`,
            at: approvedAt,
          },
        ],
      },
      { id: "granting", state: "upcoming" },
      { id: "active", state: "upcoming" },
    ]);
    expect(result.stages[1]?.steps?.[0]?.detail).toContain(requester.fullName);
  });

  it("keeps a failed grant and a cancelled approval distinct", () => {
    const failed = createRequestItemDetail({
      status: "failed",
      timeline: [
        { stage: "approved", step: 1, actor: approver, at: approvedAt },
        { stage: "provisioning", at: approvedAt },
        { stage: "failed", reason: "group_missing", at: finishedAt },
      ],
    });
    const cancelled = createRequestItemDetail({
      status: "cancelled",
      timeline: [
        {
          stage: "cancelled",
          at: finishedAt,
          reason: "author_cancelled",
          comment: "No longer needed",
        },
      ],
    });

    const failedStages = buildItemStages(failed, request, "en", t, "myAccess").stages;
    expect(failedStages.find(({ id }) => id === "granting")).toMatchObject({
      state: "failed",
      at: finishedAt,
      detail: expect.stringContaining(getReasonText("en", "connector", "group_missing")),
      steps: [{ at: approvedAt }],
    });
    expect(buildItemStages(cancelled, request, "en", t, "myAccess").stages).toMatchObject([
      { id: "submitted" },
      {
        id: "approval",
        state: "closed",
        at: finishedAt,
        detail: expect.stringContaining("No longer needed"),
      },
    ]);
  });

  it("shows a granted item as active and names the location of the access", () => {
    const item = createRequestItemDetail({
      status: "provisioned",
      requestedUntil: undefined,
      timeline: [{ stage: "provisioned", at: finishedAt }],
    });
    const result = buildItemStages(item, request, "en", t, "person");

    expect(result.stages.find(({ id }) => id === "granting")).toMatchObject({
      state: "done",
      at: finishedAt,
    });
    expect(result.stages.find(({ id }) => id === "active")).toMatchObject({
      state: "done",
      detail: t("common.noExpiry"),
    });
    expect(result.summary).toContain(t("requests.inPerson"));
  });
});
