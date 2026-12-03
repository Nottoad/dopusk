import { runConnectorContract } from "@dopusk/connector-kit/testing";
import { createGitHubConnector } from "../src";
import type { GitHubExternalRef } from "../src/schema";
import { createGitHubStub } from "../testing";

runConnectorContract<GitHubExternalRef>(({ failOnPage } = {}) => {
  const now = () => Date.parse("2026-01-02T03:04:05Z");
  const stub = createGitHubStub(now, failOnPage);
  return {
    connector: createGitHubConnector(stub, { now, fetch: stub.fetch }),
    account: { externalId: "12", login: "bob" },
    ref: { object: "team:example/engineering", level: "maintainer" },
    missingAccount: { externalId: "404", login: "missing" },
    missingRef: { object: "team:example/missing", level: "member" },
  };
});
