import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeRequestDraft } from "../../src/features/catalog/draftStore";
import { chooseDemoPersona } from "../../src/features/demo/demo";
import { startDemo } from "../../src/features/demo/startDemo";
import {
  isSetupDeferred,
  isSignInStepConfirmed,
  markSetupDeferred,
  markSignInStepConfirmed,
} from "../../src/features/setup/setupModel";

vi.mock("../../src/mocks/browser", () => ({ startBrowserMocks: async () => undefined }));

const USER_ID = 1;
// OnboardingView keeps its draft under this key; its writer is private to the view.
const ONBOARDING_DRAFT_KEY = `dopusk.onboardingDraft.v1:${USER_ID}`;

function setController(controller: object | null): void {
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: { controller },
  });
}

/** What a visitor leaves behind before reloading: a cart draft, an onboarding draft, setup marks, a persona. */
function leaveDemoState(): void {
  writeRequestDraft(USER_ID, {
    recipientMode: "me",
    recipient: null,
    items: [],
    justification: "Fictional reason",
    updatedAt: 0,
  });
  window.sessionStorage.setItem(
    ONBOARDING_DRAFT_KEY,
    JSON.stringify({ fullName: "Fictional Review Person" }),
  );
  markSignInStepConfirmed();
  markSetupDeferred();
  chooseDemoPersona("admin", "ru");
  window.localStorage.setItem("dopusk.locale", "ru");
}

beforeEach(() => {
  vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("demo restart", () => {
  it("starts every page load from empty browser storage", async () => {
    leaveDemoState();
    expect(window.localStorage.length).toBeGreaterThan(0);
    expect(window.sessionStorage.length).toBeGreaterThan(0);
    expect(isSignInStepConfirmed()).toBe(true);
    expect(isSetupDeferred()).toBe(true);

    setController({});
    expect(await startDemo()).toBe("ready");

    expect(Object.keys(window.localStorage)).toEqual([]);
    expect(Object.keys(window.sessionStorage)).toEqual([]);
    expect(isSignInStepConfirmed()).toBe(false);
    expect(isSetupDeferred()).toBe(false);
  });

  it("keeps the one-reload guard, so a page the worker never controls stops reloading", async () => {
    setController(null);
    expect(await startDemo()).toBe("reloading");
    expect(window.location.reload).toHaveBeenCalledTimes(1);

    leaveDemoState();
    expect(await startDemo()).toBe("unavailable");
    expect(window.location.reload).toHaveBeenCalledTimes(1);
    expect(Object.keys(window.sessionStorage)).toEqual([]);
  });
});
