const SIGN_IN_PATH = "/login";
const SESSION_EXPIRED_KEY = "dopusk.sessionExpired";
// The demo build routes through the URL hash under its base path.
const HASH_ROUTING = import.meta.env.MODE === "demo";

function routerHref(): string {
  if (HASH_ROUTING) {
    return window.location.hash.slice(1) || "/";
  }
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function markSessionExpired(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(SESSION_EXPIRED_KEY, "1");
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function consumeSessionExpired(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const raw = window.sessionStorage.getItem(SESSION_EXPIRED_KEY);
    if (raw === "1") {
      window.sessionStorage.removeItem(SESSION_EXPIRED_KEY);
      return true;
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return false;
}

export function clearSessionExpired(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(SESSION_EXPIRED_KEY);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

const ALLOWED_PATHNAME_RE = /^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9._-]+)*\/?)?$/;
const DISALLOWED_ENCODED_RE = /%(?:0[0-9a-f]|1[0-9a-f]|25|2f|5c|7f)/i;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

const LOCAL_BASE_URL = "https://dopusk.example.test";

export function sanitizeReturnTo(target: string | null | undefined): string {
  if (typeof target !== "string" || target.length === 0) {
    return "/";
  }
  if (hasControlChar(target) || /\s/u.test(target) || target.includes("\\")) {
    return "/";
  }
  if (DISALLOWED_ENCODED_RE.test(target)) {
    return "/";
  }
  if (!target.startsWith("/") || target.startsWith("//")) {
    return "/";
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(target);
  } catch {
    return "/";
  }
  if (hasControlChar(decoded) || decoded.includes("\\")) {
    return "/";
  }

  const queryIndex = target.indexOf("?");
  const hashIndex = target.indexOf("#");
  const cutIndex =
    queryIndex === -1 ? hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
  const rawPathname = cutIndex === -1 ? target : target.slice(0, cutIndex);

  if (!ALLOWED_PATHNAME_RE.test(rawPathname)) {
    return "/";
  }

  const segments = rawPathname.split("/");
  if (segments.some((seg) => seg === "." || seg === "..")) {
    return "/";
  }

  let parsed: URL;
  try {
    parsed = new URL(target, LOCAL_BASE_URL);
  } catch {
    return "/";
  }

  if (
    parsed.origin !== LOCAL_BASE_URL ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.pathname !== rawPathname
  ) {
    return "/";
  }

  if (parsed.pathname === SIGN_IN_PATH || parsed.pathname.startsWith(`${SIGN_IN_PATH}/`)) {
    return "/";
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export function buildSignInUrl(returnTo: string, signInPath = SIGN_IN_PATH): string {
  const safeReturnTo = sanitizeReturnTo(returnTo);
  return `${signInPath}?returnTo=${encodeURIComponent(safeReturnTo)}`;
}

export function readReturnToFromSearch(search: string): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return sanitizeReturnTo(params.get("returnTo"));
}

export function getCurrentReturnTo(): string {
  if (typeof window === "undefined") {
    return "/";
  }
  return sanitizeReturnTo(routerHref());
}

export function redirectToSignIn(returnTo = getCurrentReturnTo(), signInPath = SIGN_IN_PATH): void {
  if (typeof window === "undefined") {
    return;
  }
  if (routerHref().split(/[?#]/)[0] === signInPath) {
    return;
  }
  const signInUrl = buildSignInUrl(returnTo, signInPath);
  window.location.assign(HASH_ROUTING ? `${import.meta.env.BASE_URL}#${signInUrl}` : signInUrl);
}
