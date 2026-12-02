import { startBrowserMocks } from "../../mocks/browser";
import { getBrowserTabStorage } from "./storage";

const RELOAD_KEY = "dopusk.demoReloaded";

export type DemoStart = "ready" | "reloading" | "unavailable";

// The guard has to outlive the reload, so it lives in the browser's tab storage, not the demo's.
function storeReload(value: boolean): boolean {
  try {
    const storage = getBrowserTabStorage();
    if (!storage) return false;
    if (value) {
      storage.setItem(RELOAD_KEY, "1");
    } else {
      storage.removeItem(RELOAD_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

function hasReloaded(): boolean {
  try {
    return getBrowserTabStorage()?.getItem(RELOAD_KEY) === "1";
  } catch {
    return true;
  }
}

export async function startDemo(): Promise<DemoStart> {
  try {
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
