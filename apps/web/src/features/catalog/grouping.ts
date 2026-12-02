export type CatalogGroupMode = "app" | "system";

export const CATALOG_GROUP_THRESHOLD = 7;

export const CATALOG_GROUP_MODE_STORAGE_KEY = "dopusk.catalog.groupMode";
export const CATALOG_ADMIN_GROUP_MODE_STORAGE_KEY = "dopusk.catalogAdmin.groupMode";

const ROLE_TIERS: readonly (readonly string[])[] = [
  ["viewer", "viewers", "reader", "readers", "read", "ro", "readonly"],
  ["guest", "guests"],
  ["reporter", "reporters"],
  ["user", "users", "editor", "editors", "writer", "writers", "rw"],
  ["developer", "developers", "dev", "devs"],
  ["maintainer", "maintainers", "operator", "operators"],
  ["admin", "admins", "owner", "owners"],
];

export const UNKNOWN_ROLE_RANK = ROLE_TIERS.length;

const ROLE_RANK_MAP = new Map<string, number>();
for (let rank = 0; rank < ROLE_TIERS.length; rank += 1) {
  const tier = ROLE_TIERS[rank];
  if (!tier) continue;
  for (const word of tier) {
    ROLE_RANK_MAP.set(word, rank);
  }
}

export interface ParsedAccessCode {
  prefix: string | null;
  suffix: string | null;
  app: string | null;
  role: string | null;
  roleRank: number;
  knownRole: boolean;
}

export interface CatalogGroupableItem {
  code: string;
  name: string;
  system: {
    code: string;
    name: string;
  };
}

export interface CatalogRowGroup<T> {
  key: string;
  title: string;
  note?: string;
  isOther: boolean;
  rows: T[];
}

export function getRoleRank(role: string | null | undefined): number {
  if (!role) return UNKNOWN_ROLE_RANK;
  return ROLE_RANK_MAP.get(role.toLowerCase()) ?? UNKNOWN_ROLE_RANK;
}

export function parseAccessCode(code: string): ParsedAccessCode {
  const trimmed = code.trim();
  const lastDash = trimmed.lastIndexOf("-");
  if (lastDash <= 0 || lastDash === trimmed.length - 1) {
    return {
      prefix: null,
      suffix: null,
      app: null,
      role: null,
      roleRank: UNKNOWN_ROLE_RANK,
      knownRole: false,
    };
  }

  const prefix = trimmed.slice(0, lastDash);
  const suffix = trimmed.slice(lastDash + 1);
  if (!/[a-z]/i.test(suffix)) {
    return {
      prefix: null,
      suffix: null,
      app: null,
      role: null,
      roleRank: UNKNOWN_ROLE_RANK,
      knownRole: false,
    };
  }
  const roleRank = getRoleRank(suffix);
  const knownRole = roleRank < UNKNOWN_ROLE_RANK;

  return {
    prefix,
    suffix,
    app: knownRole ? prefix : null,
    role: knownRole ? suffix : null,
    roleRank,
    knownRole,
  };
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

interface IndexedEntry<T> {
  row: T;
  item: CatalogGroupableItem;
  parsed: ParsedAccessCode;
}

function collectSystemNote<T>(entries: readonly IndexedEntry<T>[]): string | undefined {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const sysName = entry.item.system.name;
    if (seen.has(sysName)) continue;
    seen.add(sysName);
    names.push(sysName);
  }
  return names.length > 0 ? names.join(" · ") : undefined;
}

function compareEntriesByRole<T>(a: IndexedEntry<T>, b: IndexedEntry<T>): number {
  if (a.parsed.roleRank !== b.parsed.roleRank) {
    return a.parsed.roleRank - b.parsed.roleRank;
  }
  const suffixCmp = compareText(a.parsed.suffix ?? "", b.parsed.suffix ?? "");
  if (suffixCmp !== 0) return suffixCmp;
  const nameCmp = compareText(a.item.name, b.item.name);
  if (nameCmp !== 0) return nameCmp;
  return compareText(a.item.code, b.item.code);
}

export function groupCatalogRows<T>(
  rows: readonly T[],
  getItem: (row: T) => CatalogGroupableItem,
  options: {
    mode: CatalogGroupMode;
    otherLabel: string;
  },
): CatalogRowGroup<T>[] {
  if (options.mode === "system") {
    const groups: CatalogRowGroup<T>[] = [];
    const byCode = new Map<string, CatalogRowGroup<T>>();
    for (const row of rows) {
      const sys = getItem(row).system;
      let grp = byCode.get(sys.code);
      if (!grp) {
        grp = {
          key: `sys:${sys.code}`,
          title: sys.name,
          isOther: false,
          rows: [],
        };
        byCode.set(sys.code, grp);
        groups.push(grp);
      }
      grp.rows.push(row);
    }
    return groups;
  }

  const entries: IndexedEntry<T>[] = rows.map((row) => {
    const item = getItem(row);
    return {
      row,
      item,
      parsed: parseAccessCode(item.code),
    };
  });

  const prefixCounts = new Map<string, number>();
  for (const entry of entries) {
    if (entry.parsed.prefix === null) continue;
    const prefixKey = entry.parsed.prefix.toLowerCase();
    prefixCounts.set(prefixKey, (prefixCounts.get(prefixKey) ?? 0) + 1);
  }

  const appBuckets = new Map<string, { title: string; entries: IndexedEntry<T>[] }>();
  const otherEntries: IndexedEntry<T>[] = [];

  for (const entry of entries) {
    const prefix = entry.parsed.prefix;
    const prefixKey = prefix?.toLowerCase() ?? null;
    const hasSharedPrefix = prefixKey !== null && (prefixCounts.get(prefixKey) ?? 0) >= 2;
    if (prefix !== null && prefixKey !== null && (entry.parsed.knownRole || hasSharedPrefix)) {
      let bucket = appBuckets.get(prefixKey);
      if (!bucket) {
        bucket = { title: prefix, entries: [] };
        appBuckets.set(prefixKey, bucket);
      }
      bucket.entries.push(entry);
    } else {
      otherEntries.push(entry);
    }
  }

  const sortedAppGroups: CatalogRowGroup<T>[] = Array.from(appBuckets.entries())
    .sort(([, a], [, b]) => compareText(a.title, b.title))
    .map(([prefixKey, bucket]) => {
      const sorted = [...bucket.entries].sort(compareEntriesByRole);
      return {
        key: `app:${prefixKey}`,
        title: bucket.title,
        note: collectSystemNote(sorted),
        isOther: false,
        rows: sorted.map((entry) => entry.row),
      };
    });

  if (otherEntries.length > 0) {
    sortedAppGroups.push({
      key: "other",
      title: options.otherLabel,
      note: collectSystemNote(otherEntries),
      isOther: true,
      rows: otherEntries.map((entry) => entry.row),
    });
  }

  return sortedAppGroups;
}

export function readStoredGroupMode(storageKey: string): CatalogGroupMode {
  if (typeof window === "undefined") return "app";
  try {
    return window.localStorage.getItem(storageKey) === "system" ? "system" : "app";
  } catch {
    return "app";
  }
}

export function writeStoredGroupMode(storageKey: string, mode: CatalogGroupMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, mode);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}
