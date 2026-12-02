import { setupWorker } from "msw/browser";
import { browserMockHandlers } from "./registry";

const worker = setupWorker(...browserMockHandlers);

let startPromise: Promise<void> | null = null;

export function startBrowserMocks(): Promise<void> {
  if (!startPromise) {
    startPromise = worker
      .start({
        serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
        onUnhandledFrame: "bypass",
      })
      .then(() => undefined);
  }
  return startPromise;
}
