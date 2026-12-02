import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeRequestDraft } from "../../src/features/catalog/draftStore";
import { chooseDemoPersona } from "../../src/features/demo/demo";
import { startDemo } from "../../src/features/demo/startDemo";
import { isolateDemoStorage } from "../../src/features/demo/storage";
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
const STORAGE_NAMES = ["localStorage", "sessionStorage"] as const;

let browserLocal: Storage;
let browserSession: Storage;
let ownDescriptors: Partial<Record<(typeof STORAGE_NAMES)[number], PropertyDescriptor>>;

function setController(controller: object | null): void {
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: { controller },
  });
}

/** What a visitor leaves behind: a cart draft, an onboarding draft, setup marks, a persona. */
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
}

function restoreBrowserStorage(): void {
  for (const name of STORAGE_NAMES) {
    const descriptor = ownDescriptors[name];
    if (descriptor) {
      Object.defineProperty(window, name, descriptor);
    } else {
      Reflect.deleteProperty(window, name);
    }
  }
}

/** A new document of the demo: browser storage again, the isolation in main.tsx, then the start. */
async function loadDemo(): Promise<string> {
  restoreBrowserStorage();
  isolateDemoStorage();
  return startDemo();
}

beforeEach(() => {
  browserLocal = window.localStorage;
  browserSession = window.sessionStorage;
  ownDescriptors = {};
  for (const name of STORAGE_NAMES) {
    const descriptor = Object.getOwnPropertyDescriptor(window, name);
    if (descriptor) ownDescriptors[name] = descriptor;
  }
  vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  restoreBrowserStorage();
  browserLocal.clear();
  browserSession.clear();
});

describe("demo storage", () => {
  it("keeps a tab's state off browser storage, which another tab's start leaves alone", async () => {
    browserLocal.setItem("dopusk.otherTab", "kept");
    setController({});
    expect(await loadDemo()).toBe("ready");
    expect(browserLocal.getItem("dopusk.otherTab")).toBe("kept");
    expect(window.localStorage.getItem("dopusk.otherTab")).toBeNull();

    leaveDemoState();
    expect(isSignInStepConfirmed()).toBe(true);
    expect(isSetupDeferred()).toBe(true);
    expect(browserLocal.length).toBe(1);
    expect(browserSession.length).toBe(0);
  });

  it("starts a reloaded tab from empty storage", async () => {
    setController({});
    await loadDemo();
    leaveDemoState();

    expect(await loadDemo()).toBe("ready");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(isSignInStepConfirmed()).toBe(false);
    expect(isSetupDeferred()).toBe(false);
  });

  it("keeps the one-reload guard across a reload, so a page the worker never controls stops reloading", async () => {
    setController(null);
    expect(await loadDemo()).toBe("reloading");
    expect(window.location.reload).toHaveBeenCalledTimes(1);

    expect(await loadDemo()).toBe("unavailable");
    expect(window.location.reload).toHaveBeenCalledTimes(1);
    expect(browserSession.length).toBe(0);
  });
});
