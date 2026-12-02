import { startBrowserMocks } from "../../mocks/browser";

const RELOAD_KEY = "dopusk.demoReloaded";

export type DemoStart = "ready" | "reloading" | "unavailable";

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
