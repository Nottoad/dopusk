import { expect, it } from "bun:test";
import { createGitHubConnector } from "../src";
import { createGitHubStub } from "../testing";

it("rejects member reads outside the configured GitHub scope before any HTTP request", async () => {
  const now = () => Date.parse("2026-01-02T03:04:05Z");
  const stub = createGitHubStub(now);
  const connector = createGitHubConnector(
    {
      connection: { ...stub.connection, scope: { teams: ["engineering"], org: false } },
      secrets: stub.secrets,
    },
    { fetch: stub.fetch, now },
  );
  const results = await Promise.allSettled([
    connector.listMembers("org:another"),
    connector.listMembers("org:example"),
    connector.listMembers("team:another/engineering"),
    connector.listMembers("team:example/operations"),
    connector.listMembers("repo:example/engineering"),
  ]);
  expect(stub.requests).toEqual([]);
  for (const result of results) {
    expect(result).toMatchObject({
      status: "rejected",
      reason: { kind: "permanent", reason: "system_denied" },
    });
  }

  const objects = await connector.listObjects();
  expect(
    objects.filter(({ kind }) => kind === "group").map(({ externalId }) => externalId),
  ).toEqual(["team:example/engineering"]);
  expect(stub.requests.filter((request) => request.includes("/teams"))).toEqual([
    "GET /orgs/example/teams/engineering",
  ]);
  expect(await connector.listMembers("team:example/engineering")).toHaveLength(2);
});
