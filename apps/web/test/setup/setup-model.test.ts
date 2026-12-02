import { createSetupState } from "@dopusk/contract/testing";
import { describe, expect, it } from "vitest";
import {
  getCheckedStepStatuses,
  getIncompleteStepHints,
  isSignInStepDone,
} from "../../src/features/setup/setupModel";

describe("setupModel: sign-in status and incomplete hints", () => {
  it("includes sign-in status from settings revision and confirmation", () => {
    const state = createSetupState({
      openSteps: 0,
      systems: { total: 1, ready: 1 },
      catalog: { entitlements: 2, notRequestable: 0, withoutOwners: 0, bySystem: [] },
      admins: 2,
    });

    expect(getCheckedStepStatuses(state, { settingsRevision: 1, confirmed: false })).toEqual({
      "sign-in": "open",
      systems: "done",
      import: "done",
      people: "done",
    });

    expect(getCheckedStepStatuses(state, { settingsRevision: 2, confirmed: false })).toEqual({
      "sign-in": "done",
      systems: "done",
      import: "done",
      people: "done",
    });
  });

  it("marks sign-in done only after settings were saved or confirmed", () => {
    expect(isSignInStepDone({ settingsRevision: undefined, confirmed: false })).toBe(false);
    expect(isSignInStepDone({ settingsRevision: 1, confirmed: false })).toBe(false);
    expect(isSignInStepDone({ settingsRevision: 2, confirmed: false })).toBe(true);
    expect(isSignInStepDone({ settingsRevision: 1, confirmed: true })).toBe(true);
  });

  it("collects short hints only for incomplete steps", () => {
    const openState = createSetupState({
      systems: { total: 2, ready: 1 },
      catalog: { entitlements: 0, notRequestable: 0, withoutOwners: 3, bySystem: [] },
      admins: 1,
    });

    expect(getIncompleteStepHints(openState, { settingsRevision: 1, confirmed: false })).toEqual({
      "sign-in": [{ kind: "sign-in-unconfirmed" }],
      systems: [{ kind: "systems-not-ready", ready: 1, total: 2 }],
      import: [{ kind: "empty-catalog" }],
      people: [{ kind: "need-second-admin" }, { kind: "without-owners", count: 3 }],
    });

    expect(
      getIncompleteStepHints(
        { ...openState, systems: { total: 0, ready: 0 } },
        { settingsRevision: undefined, confirmed: false },
      ),
    ).toMatchObject({
      "sign-in": [],
      systems: [{ kind: "no-systems" }],
    });

    const doneState = createSetupState({
      systems: { total: 2, ready: 2 },
      catalog: { entitlements: 4, notRequestable: 0, withoutOwners: 0, bySystem: [] },
      admins: 2,
    });

    expect(getIncompleteStepHints(doneState, { settingsRevision: 2, confirmed: false })).toEqual({
      "sign-in": [],
      systems: [],
      import: [],
      people: [],
    });
  });
});
