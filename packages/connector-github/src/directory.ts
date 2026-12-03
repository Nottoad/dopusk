import {
  type ConnectorAccount,
  ConnectorError,
  type ConnectorErrorReason,
  ConnectorSecretRejectedError,
  type ExternalMember,
} from "@dopusk/connector-kit";
import { z } from "zod";
import type { GitHubAppTokens } from "./app-token";
import type { GitHubHttp } from "./http";
import { githubTeamSlugSchema } from "./schema";

const loginSchema = z.string().regex(/^[A-Za-z0-9_-]+$/);
const idSchema = z.number().int().positive();
const accountSchema = z.object({ id: idSchema, login: loginSchema });
const teamSchema = z.object({ slug: githubTeamSlugSchema, name: z.string().min(1) });
const teamLevelSchema = z.enum(["member", "maintainer"]);
const teamMemberSchema = accountSchema.extend({
  role: teamLevelSchema,
  inherited: z.boolean(),
});
const invitationSchema = z.object({
  id: idSchema,
  login: loginSchema.nullable(),
  role: z.enum(["direct_member", "admin", "billing_manager", "hiring_manager", "reinstate"]),
});
const teamMembershipSchema = z.object({
  state: z.enum(["active", "pending"]),
  role: teamLevelSchema,
});

export type GitHubTeam = z.output<typeof teamSchema>;
type GitHubInvitation = z.output<typeof invitationSchema>;
type GitHubAccount = z.output<typeof accountSchema>;

function account(user: GitHubAccount): ConnectorAccount {
  return { externalId: String(user.id), login: user.login };
}

function pendingOrgLevel(invitation: GitHubInvitation): string | undefined {
  if (invitation.role === "direct_member") return "member";
  if (invitation.role === "admin") return "admin";
  return undefined;
}

export class GitHubDirectory {
  private readonly http: GitHubHttp;
  private readonly tokens: GitHubAppTokens;
  private readonly orgPath: string;

  constructor(http: GitHubHttp, tokens: GitHubAppTokens, org: string) {
    this.http = http;
    this.tokens = tokens;
    this.orgPath = `orgs/${org}`;
  }

  async check(): Promise<void> {
    const url = this.http.url(`${this.orgPath}/members`);
    url.searchParams.set("per_page", "1");
    await this.read(url, z.array(accountSchema));
  }

  async teams(slugs: ReadonlySet<string> | undefined): Promise<GitHubTeam[]> {
    const path = `${this.orgPath}/teams`;
    if (!slugs) return this.pages(path, teamSchema);
    const teams: GitHubTeam[] = [];
    for (const slug of slugs) {
      const team = await this.optionalRead(`${path}/${slug}`, teamSchema, "group_missing");
      if (!team) continue;
      if (team.slug !== slug) {
        throw new ConnectorError(
          "permanent",
          "system_denied",
          "GitHub returned an unexpected team",
        );
      }
      teams.push(team);
    }
    return teams;
  }

  async orgMembers(): Promise<ExternalMember[]> {
    const members = new Map<string, ExternalMember>();
    for (const level of ["member", "admin"]) {
      for (const user of await this.pages(`${this.orgPath}/members?role=${level}`, accountSchema)) {
        members.set(String(user.id), { account: account(user), attrs: { level } });
      }
    }
    return [...members.values()];
  }

  async orgMemberships(): Promise<ExternalMember[]> {
    const members = await this.orgMembers();
    const pending = await this.pages(`${this.orgPath}/invitations`, invitationSchema);
    const invites: ExternalMember[] = [];
    for (const invitation of pending) {
      invites.push(await this.pendingMember(invitation, pendingOrgLevel(invitation)));
    }
    return mergeMemberships(invites, members);
  }

  async teamMemberships(slug: string): Promise<ExternalMember[]> {
    const path = `${this.orgPath}/teams/${slug}`;
    const members = (await this.pages(`${path}/members`, teamMemberSchema, "group_missing"))
      .filter((user) => !user.inherited)
      .map((user) => ({ account: account(user), attrs: { level: user.role } }));
    const pending = await this.pages(`${path}/invitations`, invitationSchema, "group_missing");
    const invites: ExternalMember[] = [];
    for (const invitation of pending) {
      const membership = invitation.login
        ? await this.optionalRead(
            `${path}/memberships/${invitation.login}`,
            teamMembershipSchema,
            "account_missing",
          )
        : undefined;
      invites.push(
        await this.pendingMember(
          invitation,
          membership?.state === "pending" ? membership.role : undefined,
        ),
      );
    }
    return mergeMemberships(invites, members);
  }

  private async pendingMember(
    invitation: GitHubInvitation,
    level?: string,
  ): Promise<ExternalMember> {
    const login = invitation.login;
    const user = login
      ? await this.optionalRead(`users/${login}`, accountSchema, "account_missing")
      : undefined;
    if (user && user.login.toLowerCase() !== login?.toLowerCase()) {
      throw new ConnectorError("permanent", "system_denied", "GitHub returned an unexpected user");
    }
    return {
      account: user
        ? account(user)
        : { externalId: `invitation:${invitation.id}`, ...(login ? { login } : {}) },
      attrs: { state: "pending", ...(level === undefined ? {} : { level }) },
    };
  }

  private async optionalRead<T>(
    path: string,
    schema: z.ZodType<T>,
    notFound: "account_missing" | "group_missing",
  ): Promise<T | undefined> {
    try {
      return (await this.read(this.http.url(path), schema, notFound)).data;
    } catch (error) {
      if (error instanceof ConnectorError && error.reason === notFound) return undefined;
      throw error;
    }
  }

  private async pages<T>(
    path: string,
    item: z.ZodType<T>,
    notFound?: ConnectorErrorReason,
  ): Promise<T[]> {
    const url = this.http.url(path);
    url.searchParams.set("per_page", "100");
    const schema = z.array(item);
    const result: T[] = [];
    for (let page = 1; ; page += 1) {
      url.searchParams.set("page", String(page));
      const { data, link } = await this.read(url, schema, notFound);
      result.push(...data);
      const next = /<([^>]+)>\s*;\s*rel="next"/.exec(link ?? "")?.[1];
      if (!next) return result;
      // Only the page number comes from GitHub. The scoped endpoint and credentials stay local.
      if (URL.parse(next, url)?.searchParams.get("page") !== String(page + 1)) {
        throw new ConnectorError("retryable", "system_unavailable", "Invalid GitHub pagination");
      }
    }
  }

  private async read<T>(url: URL, schema: z.ZodType<T>, notFound?: ConnectorErrorReason) {
    const token = await this.tokens.get();
    try {
      return await this.http.request(url, token.value, schema, { notFound });
    } catch (error) {
      if (!(error instanceof ConnectorSecretRejectedError)) throw error;
      this.tokens.invalidate(token);
      const refreshed = await this.tokens.get();
      return this.http.request(url, refreshed.value, schema, { notFound });
    }
  }
}

function mergeMemberships(pending: readonly ExternalMember[], active: readonly ExternalMember[]) {
  return [
    ...new Map(
      [...pending, ...active].map((member) => [member.account.externalId, member]),
    ).values(),
  ];
}
