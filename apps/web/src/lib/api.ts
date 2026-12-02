import type { App } from "@dopusk/contract";
import { treaty } from "@elysiajs/eden";

function defaultBaseUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "http://localhost";
}

export function createApiClient(baseUrl: string = defaultBaseUrl()) {
  return treaty<App>(baseUrl);
}

export const api = createApiClient();
