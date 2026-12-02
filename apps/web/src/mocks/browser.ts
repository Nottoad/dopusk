import { setupWorker } from "msw/browser";
import { browserMockHandlers } from "./registry";

const worker = setupWorker(...browserMockHandlers);

let startPromise: Promise<void> | null = null;

export function startBrowserMocks(): Promise<void> {
  if (!startPromise) {
    startPromise = worker
      .start({
        onUnhandledFrame: "bypass",
      })
      .then(() => undefined);
  }
  return startPromise;
}

export function getBrowserMockWorker() {
  return worker;
}
