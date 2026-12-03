import { httpBaseUrlSchema } from "@dopusk/config";
import type { ConnectorSchema } from "@dopusk/connector-kit";
import { z } from "zod";

const GITLAB_ACCESS_LEVELS = {
  guest: 10,
  reporter: 20,
  developer: 30,
  maintainer: 40,
  owner: 50,
} as const;

const GITLAB_ACCESS_LEVEL_NAMES = [
  "guest",
  "reporter",
  "developer",
  "maintainer",
  "owner",
] as const;

export type GitLabAccessLevel = (typeof GITLAB_ACCESS_LEVEL_NAMES)[number];

const LEVEL_CODE_TO_NAME: Readonly<Record<number, GitLabAccessLevel>> = {
  10: "guest",
  20: "reporter",
  30: "developer",
  40: "maintainer",
  50: "owner",
};

export function gitlabAccessLevelToNumber(level: GitLabAccessLevel): number {
  return GITLAB_ACCESS_LEVELS[level];
}

export function formatGitLabAccessLevel(code: number): string {
  return LEVEL_CODE_TO_NAME[code] ?? String(code);
}

export type GitLabObjectKind = "group" | "project";

export interface ParsedGitLabObject {
  readonly kind: GitLabObjectKind;
  readonly path: string;
  readonly canonical: string;
}

function isValidGitLabPath(path: string): boolean {
  if (path.length === 0 || path.startsWith("/") || path.endsWith("/")) {
    return false;
  }
  if (path.includes("//") || /[\s?#]/.test(path)) {
    return false;
  }
  return true;
}

export function parseGitLabObject(raw: string): ParsedGitLabObject | null {
  const colonIdx = raw.indexOf(":");
  if (colonIdx === -1) {
    return null;
  }
  const kind = raw.slice(0, colonIdx);
  const path = raw.slice(colonIdx + 1);
  if (kind !== "group" && kind !== "project") {
    return null;
  }
  if (!isValidGitLabPath(path)) {
    return null;
  }
  return { kind, path, canonical: `${kind}:${path}` };
}

const gitlabObjectRefSchema = z
  .string()
  .min(1, "GitLab object is required")
  .refine((value) => parseGitLabObject(value) !== null, {
    message: "Expected 'group:<path>' or 'project:<path>' without leading/trailing slashes",
  });

const gitlabLevelSchema = z.enum(GITLAB_ACCESS_LEVEL_NAMES);

export const gitlabExternalRefSchema = z
  .object({
    object: gitlabObjectRefSchema,
    level: gitlabLevelSchema,
    maxLevel: gitlabLevelSchema.optional(),
  })
  .refine(
    ({ level, maxLevel }) =>
      maxLevel === undefined ||
      gitlabAccessLevelToNumber(level) <= gitlabAccessLevelToNumber(maxLevel),
    { path: ["maxLevel"], message: "Maximum level must be at least the default level" },
  );

export type GitLabExternalRef = z.output<typeof gitlabExternalRefSchema>;

export const GITLAB_CONNECTOR_TYPE = "gitlab";

const GITLAB_CONNECTOR_CAPABILITIES = ["ensureAccount", "disableAccount"] as const;

export const DEFAULT_GITLAB_PROTECTED_ACCOUNTS = ["root"] as const;

function stripKindPrefix(kind: GitLabObjectKind, value: string): string | null {
  const ownPrefix = `${kind}:`;
  const otherPrefix = kind === "group" ? "project:" : "group:";
  if (value.startsWith(otherPrefix)) {
    return null;
  }
  const stripped = value.startsWith(ownPrefix) ? value.slice(ownPrefix.length) : value;
  return isValidGitLabPath(stripped) ? stripped : null;
}

function makeScopePathSchema(kind: GitLabObjectKind) {
  return z
    .string()
    .trim()
    .min(1, "Scope path cannot be empty")
    .refine((value) => stripKindPrefix(kind, value) !== null, {
      message: `Expected a valid GitLab ${kind} path`,
    });
}

const gitlabScopeSchema = z
  .object({
    groups: z.array(makeScopePathSchema("group")).optional(),
    projects: z.array(makeScopePathSchema("project")).optional(),
    // Enforced on user creation and disabling; not enforced on membership grant/revoke.
    usernamePrefix: z.string().trim().min(1).optional(),
  })
  .strict();

export type GitLabScope = z.output<typeof gitlabScopeSchema>;

const gitlabImportSchema = z
  .object({
    excludeGroups: z.array(z.string().trim().min(1)).optional(),
    excludeAccounts: z.array(z.string().trim().min(1)).optional(),
    serviceAccounts: z.array(z.string().trim().min(1)).optional(),
    legacyAccounts: z.array(z.string().trim().min(1)).optional(),
    externalAccounts: z.array(z.string().trim().min(1)).optional(),
  })
  .strict();

export const gitlabConnectionSchema = z
  .object({
    baseUrl: httpBaseUrlSchema,
    oidcProvider: z.string().trim().min(1).optional(),
    createAccounts: z.boolean().optional(),
    scope: gitlabScopeSchema.optional(),
    import: gitlabImportSchema.optional(),
    protectedAccounts: z.array(z.string().trim().min(1)).optional(),
  })
  .strict()
  .superRefine((connection, ctx) => {
    if (connection.createAccounts === true && !connection.oidcProvider) {
      ctx.addIssue({
        code: "custom",
        path: ["oidcProvider"],
        message: "GitLab connection.oidcProvider is required when account creation is enabled",
      });
    }
  });

export type GitLabConnectionConfig = z.output<typeof gitlabConnectionSchema>;

export const GITLAB_CONNECTOR_SCHEMA: ConnectorSchema<GitLabExternalRef> = {
  type: GITLAB_CONNECTOR_TYPE,
  capabilities: GITLAB_CONNECTOR_CAPABILITIES,
  externalRef: gitlabExternalRefSchema,
  levels: (object) => (parseGitLabObject(object) ? GITLAB_ACCESS_LEVEL_NAMES : null),
  accountDirectory: "external",
  credentialLabel: "admin_token",
  credentialName: "GitLab admin token",
  supportsCredentialExpiryLookup: true,
  supportsGroupImport: true,
  groupImportRequiresAccessLevel: true,
  membershipProtectedAccounts: DEFAULT_GITLAB_PROTECTED_ACCOUNTS,
  connectionSchema: gitlabConnectionSchema,
  secretKeys: ["tokenEnv"],
};

export interface GitLabAllowedScope {
  readonly restricted: boolean;
  readonly groups: readonly string[];
  readonly projects: readonly string[];
  readonly allowedObjects: ReadonlySet<string>;
}

export function resolveGitLabAllowedScope(scope?: GitLabScope): GitLabAllowedScope {
  if (!scope || (scope.groups === undefined && scope.projects === undefined)) {
    return {
      restricted: false,
      groups: [],
      projects: [],
      allowedObjects: new Set(),
    };
  }

  const groups = (scope.groups ?? []).map((entry) => stripKindPrefix("group", entry) ?? entry);
  const projects = (scope.projects ?? []).map(
    (entry) => stripKindPrefix("project", entry) ?? entry,
  );
  const allowedObjects = new Set<string>([
    ...groups.map((path) => `group:${path}`),
    ...projects.map((path) => `project:${path}`),
  ]);

  return {
    restricted: true,
    groups,
    projects,
    allowedObjects,
  };
}

export function isObjectAllowedByScope(object: string, scope?: GitLabScope): boolean {
  const resolved = resolveGitLabAllowedScope(scope);
  if (!resolved.restricted) {
    return true;
  }
  return resolved.allowedObjects.has(object);
}

export function isLoginAllowedByScope(login: string, scope?: GitLabScope): boolean {
  const prefix = scope?.usernamePrefix?.trim();
  if (!prefix) {
    return true;
  }
  return login.startsWith(prefix);
}

export function resolveGitLabProtectedAccounts(
  configured?: readonly string[],
): ReadonlySet<string> {
  const protectedSet = new Set<string>();
  for (const entry of [...DEFAULT_GITLAB_PROTECTED_ACCOUNTS, ...(configured ?? [])]) {
    const normalized = entry.trim().toLowerCase();
    if (normalized.length > 0) {
      protectedSet.add(normalized);
    }
  }
  return protectedSet;
}
