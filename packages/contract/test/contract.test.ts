import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";
import { checkContractConsistency, checkOpenApiSnapshot } from "../scripts/contract-check";
import { requestItemDetailSchema, type TimelineStep } from "../src/index";
import { createRequestItemDetail, createSecondPersonSummary, MOCK_NOW } from "../testing";

const PKG_DIR = resolve(import.meta.dir, "..");
const ROOT_DIR = resolve(PKG_DIR, "../..");

describe("@dopusk/contract", () => {
  it("matches every route in docs/API.md and has no unregistered routes", () => {
    expect(checkContractConsistency(ROOT_DIR)).toEqual([]);
  });

  it("matches committed openapi.json snapshot", () => {
    expect(checkOpenApiSnapshot(resolve(PKG_DIR, "openapi.json"))).toEqual([]);
  });

  it("preserves explicitly recorded roles on decision stages", () => {
    const item = createRequestItemDetail();
    const common = { step: 1 as const, at: MOCK_NOW, actor: createSecondPersonSummary() };
    const timeline: TimelineStep[] = [
      { ...common, stage: "approved", role: "systemOwner" },
      { ...common, stage: "rejected", role: "owner" },
      { ...common, stage: "rejected", role: "admin" },
      { ...common, stage: "approved" },
    ];
    expect(requestItemDetailSchema.parse({ ...item, timeline }).timeline).toEqual(timeline);
  });
});
