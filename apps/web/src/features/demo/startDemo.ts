const RELOAD_KEY = "dopusk.demoReloaded";

export type DemoStart = "ready" | "reloading" | "unavailable";

function clearStorage(getStorage: () => Storage, keep: readonly string[] = []): void {
  try {
    const storage = getStorage();
    const kept = keep.map((key) => [key, storage.getItem(key)] as const);
    storage.clear();
    for (const [key, value] of kept) {
      if (value !== null) storage.setItem(key, value);
    }
  } catch {
    // Unavailable storage keeps nothing across loads anyway.
  }
}

/**
 * The demo strip promises that a reload resets everything, so every demo page load starts from empty
 * browser storage: drafts, setup marks, the persona and preferences alike. Only the one-reload guard
 * survives; without it a page the worker never controls would reload forever.
 */
function resetStorage(): void {
  clearStorage(() => window.localStorage);
  clearStorage(() => window.sessionStorage, [RELOAD_KEY]);
}

function storeReload(value: boolean): boolean {
  try {
    if (value) {
      window.sessionStorage.setItem(RELOAD_KEY, "1");
    } else {
      window.sessionStorage.removeItem(RELOAD_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

function hasReloaded(): boolean {
  try {
    return window.sessionStorage.getItem(RELOAD_KEY) === "1";
  } catch {
    return true;
  }
}

export async function startDemo(): Promise<DemoStart> {
  // Before the mocks load: some of them read storage when their module starts.
  resetStorage();
  try {
    const { startBrowserMocks } = await import("../../mocks/browser");
    await startBrowserMocks();
  } catch {
    storeReload(false);
    return "unavailable";
  }
  // Without the Service Worker API MSW patches fetch in the page instead, so no controller is needed.
  if (!("serviceWorker" in navigator) || navigator.serviceWorker.controller !== null) {
    storeReload(false);
    return "ready";
  }
  // A hard reload bypasses the worker until the next plain one.
  if (hasReloaded()) {
    storeReload(false);
    return "unavailable";
  }
  if (!storeReload(true)) {
    return "unavailable";
  }
  window.location.reload();
  return "reloading";
}
