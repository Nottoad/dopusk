import {
  createRequestDetail,
  createRequestItemDetail,
  createSecondPersonSummary,
} from "@dopusk/contract/testing";
import { createTranslator } from "@dopusk/i18n";
import { describe, expect, it } from "vitest";
import { buildRequestActivity } from "../../src/features/requests/requestFormatters";

const t = createTranslator("en");
const approvedAt = "2026-11-27T12:40:00.003Z";

describe("request activity order", () => {
  it.each([
    ["the same millisecond", approvedAt],
    ["a task timestamp three milliseconds earlier than its decision", "2026-11-27T12:40:00.000Z"],
  ])("lists the outcome before its start and decision with %s", (_, startedAt) => {
    const item = createRequestItemDetail({
      status: "provisioned",
      timeline: [
        { stage: "approved", step: 1, at: approvedAt, actor: createSecondPersonSummary() },
        { stage: "provisioning", at: startedAt },
        { stage: "provisioned", at: approvedAt },
      ],
    });
    const detail = createRequestDetail({ items: [item] });

    expect(buildRequestActivity(detail, "en", t).map(({ id }) => id)).toEqual([
      `item-${item.id}-provisioned-2`,
      `item-${item.id}-provisioning-1`,
      `item-${item.id}-approved-1-0`,
      `submitted-${detail.id}`,
    ]);
  });
});
