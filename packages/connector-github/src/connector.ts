import {
  type ConnectionCheck,
  type Connector,
  type ConnectorContext,
  ConnectorError,
  type ExternalMember,
  type ExternalObject,
  type MutationResult,
} from "@dopusk/connector-kit";
import { GitHubAppTokens } from "./app-token";
import { GitHubDirectory } from "./directory";
import { type GitHubConnectorOptions, GitHubHttp } from "./http";
import {
  GITHUB_CONNECTOR_SCHEMA,
  type GitHubExternalRef,
  githubConnectionSchema,
  parseGitHubObject,
} from "./schema";

export function createGitHubConnector(
  context: ConnectorContext,
  options: GitHubConnectorOptions = {},
): Connector<GitHubExternalRef> {
  const parsed = githubConnectionSchema.safeParse(context.connection);
  if (!parsed.success) {
    throw new ConnectorError("permanent", "system_denied", "Invalid GitHub connection");
  }
  const connection = parsed.data;
  const { org, scope } = connection;
  const teamSlugs = scope?.teams === undefined ? undefined : new Set(scope.teams);
  const includeOrg = scope?.org !== false;
  const http = new GitHubHttp(connection.baseUrl, options);
  const tokens = new GitHubAppTokens(http, connection, context.secrets.privateKeyEnv);
  const directory = new GitHubDirectory(http, tokens, org);

  function rejectWrite(): Promise<MutationResult> {
    return Promise.reject(
      new ConnectorError("permanent", "system_denied", "GitHub connector is read-only"),
    );
  }

  return {
    describe: () => GITHUB_CONNECTOR_SCHEMA,
    async check(): Promise<ConnectionCheck> {
      await directory.check();
      return { reachable: true, missingPermissions: [], warnings: [] };
    },
    async listObjects(): Promise<readonly ExternalObject[]> {
      const groups: ExternalObject[] = includeOrg
        ? [{ kind: "group", externalId: `org:${org}`, name: org, attrs: {} }]
        : [];
      for (const team of await directory.teams(teamSlugs)) {
        groups.push({
          kind: "group",
          externalId: `team:${org}/${team.slug}`,
          name: team.name,
          attrs: {},
        });
      }
      const accounts = (await directory.orgMembers()).map(
        ({ account, attrs }): ExternalObject => ({
          kind: "account",
          externalId: account.externalId,
          name: account.login ?? account.externalId,
          attrs: { login: account.login, role: attrs.level, enabled: true },
        }),
      );
      return [...groups, ...accounts];
    },
    async listMembers(object: string): Promise<readonly ExternalMember[]> {
      const ref = parseGitHubObject(object);
      if (!ref) {
        throw new ConnectorError("permanent", "group_missing", "Invalid GitHub object");
      }
      if (
        ref.org !== org ||
        ref.kind === "repo" ||
        (ref.kind === "org" && !includeOrg) ||
        (ref.kind === "team" && teamSlugs && !teamSlugs.has(ref.slug))
      ) {
        throw new ConnectorError("permanent", "system_denied", "GitHub object is outside scope");
      }
      return ref.kind === "org" ? directory.orgMemberships() : directory.teamMemberships(ref.slug);
    },
    grant: rejectWrite,
    revoke: rejectWrite,
  };
}
