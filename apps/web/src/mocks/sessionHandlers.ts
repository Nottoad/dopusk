import type { Locale } from "@dopusk/contract";
import { createMeResponse } from "@dopusk/contract/testing";
import { HttpResponse, http } from "msw";
import { getMockScenario } from "./controller";
import { getMockAdminCount } from "./users";

const SIGNED_IN_KEY = "dopusk.mockSignedIn";
const LOCALE_KEY = "dopusk.mockLocale";
const ROLE_KEY = "dopusk.mockRole";

function isSignedIn(): boolean {
  try {
    return window.sessionStorage.getItem(SIGNED_IN_KEY) !== "false";
  } catch {
    return true;
  }
}

function setSignedIn(next: boolean): void {
  try {
    window.sessionStorage.setItem(SIGNED_IN_KEY, next ? "true" : "false");
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function getStoredLocale(): Locale | undefined {
  try {
    const val = window.sessionStorage.getItem(LOCALE_KEY);
    return val === "ru" || val === "en" ? val : undefined;
  } catch {
    return undefined;
  }
}

function getStoredRole(): "admin" | "user" | undefined {
  try {
    const val = window.sessionStorage.getItem(ROLE_KEY);
    return val === "admin" || val === "user" ? val : undefined;
  } catch {
    return undefined;
  }
}

function setStoredLocale(locale: Locale): void {
  try {
    window.sessionStorage.setItem(LOCALE_KEY, locale);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export const sessionDevHandlers = [
  http.post("*/api/auth/sign-in/social", () => {
    if (getMockScenario() !== "default") return undefined;
    setSignedIn(true);
    return HttpResponse.json({ ok: true });
  }),

  http.post("*/api/auth/sign-out", () => {
    if (getMockScenario() !== "default") return undefined;
    setSignedIn(false);
    return HttpResponse.json({ ok: true });
  }),

  http.get("*/api/me", () => {
    if (getMockScenario() !== "default") return undefined;
    if (!isSignedIn()) {
      return HttpResponse.json(
        { code: "unauthenticated", message: "Not signed in" },
        { status: 401 },
      );
    }
    const storedLocale = getStoredLocale();
    const storedRole = getStoredRole();
    return HttpResponse.json(
      createMeResponse({
        adminCount: getMockAdminCount(),
        ...(storedLocale ? { locale: storedLocale } : {}),
        ...(storedRole ? { role: storedRole } : {}),
      }),
    );
  }),

  http.patch("*/api/me", async ({ request }) => {
    if (getMockScenario() !== "default") return undefined;
    if (!isSignedIn()) {
      return HttpResponse.json(
        { code: "unauthenticated", message: "Not signed in" },
        { status: 401 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as { locale?: unknown };
    const locale: Locale = body.locale === "ru" || body.locale === "en" ? body.locale : "en";
    setStoredLocale(locale);
    const storedRole = getStoredRole();
    return HttpResponse.json(
      createMeResponse({
        locale,
        adminCount: getMockAdminCount(),
        ...(storedRole ? { role: storedRole } : {}),
      }),
    );
  }),
];
