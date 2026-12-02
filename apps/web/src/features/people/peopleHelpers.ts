import type {
  AccessVisibility,
  EffectiveSettingsResponse,
  GrantOrigin,
  GrantStatus,
  PersonKind,
  PersonStatus,
  RequestVisibility,
} from "@dopusk/contract";
import type { TranslationKey } from "@dopusk/i18n";
import type { AvatarKind, StatusShape, StatusTone } from "@dopusk/ui";

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRY_WARN_DAYS = 14;

export function mapPersonAvatarKind(kind: PersonKind): AvatarKind {
  if (kind === "service") return "service";
  if (kind === "guest") return "external";
  return "person";
}

export function getPersonKindLabelKey(kind: PersonKind): TranslationKey {
  switch (kind) {
    case "employee":
      return "people.kindEmployee";
    case "guest":
      return "people.kindGuest";
    case "service":
      return "people.kindService";
    case "legacy":
      return "people.kindLegacy";
  }
}

export function getPersonStatusBadge(status: PersonStatus): {
  labelKey: TranslationKey;
  tone: StatusTone;
  shape: StatusShape;
} {
  switch (status) {
    case "active":
      return { labelKey: "people.statusActive", tone: "default", shape: "check" };
    case "pending":
      return { labelKey: "people.statusPending", tone: "now", shape: "clock" };
    case "disabled":
      return { labelKey: "people.statusDisabled", tone: "muted", shape: "cross" };
  }
}

export function getGrantStatusBadge(status: GrantStatus): {
  labelKey: TranslationKey;
  tone: StatusTone;
  shape: StatusShape;
} {
  switch (status) {
    case "active":
      return { labelKey: "status.active", tone: "default", shape: "check" };
    case "pending":
      return { labelKey: "status.granting", tone: "now", shape: "progress" };
    case "revoking":
      return { labelKey: "status.revoking", tone: "warn", shape: "progress" };
    case "revoked":
      return { labelKey: "status.revoked", tone: "muted", shape: "circle" };
    case "failed":
      return { labelKey: "status.notGranted", tone: "err", shape: "cross" };
  }
}

export function getGrantOriginLabelKey(origin: GrantOrigin): TranslationKey {
  switch (origin) {
    case "request":
      return "people.origin.request";
    case "import":
      return "people.origin.import";
    case "bootstrap":
      return "people.origin.bootstrap";
  }
}

export function getDirectoryLeadKey(settings?: EffectiveSettingsResponse): TranslationKey {
  const access: AccessVisibility = settings?.accessVisibility ?? "all";
  const requests: RequestVisibility = settings?.requestVisibility ?? "all";

  if (requests === "participants") {
    if (access === "admins") return "people.lead.adminsParticipants";
    if (access === "owners_admins") return "people.lead.ownersParticipants";
    return "people.lead.allParticipants";
  }

  if (access === "admins") return "people.lead.adminsAll";
  if (access === "owners_admins") return "people.lead.ownersAll";
  return "people.lead.allAll";
}

export function getAccessHiddenTitleKey(settings?: EffectiveSettingsResponse): TranslationKey {
  if (settings?.accessVisibility === "admins") {
    return "people.accessHiddenAdminsTitle";
  }
  return "people.accessHiddenOwnersTitle";
}

export function getAccessFooterNoteKey(settings?: EffectiveSettingsResponse): TranslationKey {
  if (settings?.accessVisibility === "admins") {
    return "people.accessFooterNoteAdmins";
  }
  if (settings?.accessVisibility === "owners_admins") {
    return "people.accessFooterNoteOwners";
  }
  return "people.accessFooterNoteAll";
}

export function getFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return fullName;
  const first = trimmed.split(/\s+/)[0];
  return first ?? trimmed;
}

export interface TermProgress {
  daysLeft: number;
  totalDays: number;
  ratio: number;
  tone: "default" | "warn" | "err";
  isExpired: boolean;
}

export function calcTermProgress(
  validFrom: string,
  expiresAt: string,
  now: Date = new Date(),
): TermProgress {
  const startMs = new Date(validFrom).getTime();
  const endMs = new Date(expiresAt).getTime();
  const nowMs = now.getTime();

  const totalDays =
    Number.isFinite(startMs) && Number.isFinite(endMs)
      ? Math.max(1, Math.ceil((endMs - startMs) / DAY_MS))
      : 1;
  const daysLeft = Number.isFinite(endMs) ? Math.ceil((endMs - nowMs) / DAY_MS) : 0;
  const isExpired = daysLeft <= 0;
  const clampedLeft = Math.max(0, daysLeft);
  const ratio = totalDays > 0 ? Math.min(1, clampedLeft / totalDays) : 0;
  const tone: "default" | "warn" | "err" = isExpired
    ? "err"
    : daysLeft <= EXPIRY_WARN_DAYS
      ? "warn"
      : "default";

  return {
    daysLeft,
    totalDays,
    ratio,
    tone,
    isExpired,
  };
}
