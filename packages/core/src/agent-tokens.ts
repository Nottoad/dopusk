import { systemClock } from "@dopusk/config";
import { isUserBanned } from "./auth";
import type { Clock } from "./clock";
import type { RequestPrincipal } from "./requests/common";

export const AGENT_SCOPES = ["mcp:read", "mcp:request", "mcp:approve", "mcp:drift"] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];

export interface AgentIdentity {
  actor: Extract<RequestPrincipal, { kind: "agent" }>;
  scopes: readonly AgentScope[];
}

export interface AgentTokenRecord {
  id: string;
  personId: number;
  login: string;
  personStatus: string;
  role: string;
  banned: boolean;
  banExpires: Date | null;
  expiresAt: Date;
  revokedAt: Date | null;
  scopes: readonly string[];
}

export type AgentTokenLookup = (digest: string) => Promise<AgentTokenRecord | null>;

const TOKEN_PATTERN = "dpsk_ag_[A-Za-z0-9_-]{43}";
const TOKEN = new RegExp(`^${TOKEN_PATTERN}$`);
const TOKEN_IN_TEXT = new RegExp(TOKEN_PATTERN, "g");

export function redactAgentTokens(text: string): string {
  return text.replace(TOKEN_IN_TEXT, "***");
}

export async function digestAgentToken(token: string): Promise<string | null> {
  if (!TOKEN.test(token)) {
    return null;
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Buffer.from(digest).toString("hex");
}

export function createAgentAuthenticator(lookup: AgentTokenLookup, clock: Clock = systemClock) {
  return async (token: string): Promise<AgentIdentity | null> => {
    const digest = await digestAgentToken(token);
    if (digest === null) {
      return null;
    }

    const record = await lookup(digest);
    const now = clock.now();
    if (
      !record ||
      record.revokedAt !== null ||
      record.expiresAt <= now ||
      record.personStatus !== "active" ||
      !Number.isSafeInteger(record.personId) ||
      record.personId <= 0 ||
      (record.role !== "user" && record.role !== "admin") ||
      isUserBanned(record.banned, record.banExpires, now)
    ) {
      return null;
    }

    return {
      actor: {
        kind: "agent",
        agentId: record.id,
        login: record.login,
        personId: record.personId,
        role: record.role,
      },
      scopes: AGENT_SCOPES.filter((scope) => record.scopes.includes(scope)),
    };
  };
}
