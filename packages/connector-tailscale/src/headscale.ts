import { ConnectorError } from "@dopusk/connector-kit";
import { z } from "zod";
import { createPolicyClient } from "./client";
import { createPolicyRequest, type PolicyClientOptions, readPolicyJson } from "./http";
import { headscaleConnectionSchema } from "./schema";

const policySchema = z.object({
  policy: z.string(),
  updatedAt: z.iso.datetime({ offset: true }).nullish(),
});
const versionSchema = z.object({ version: z.string() });

function supportsPolicyMembership(version: string): boolean {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:\+[a-zA-Z0-9.-]+)?$/.exec(version);
  if (!match) return false;
  const [, major, minor, patch] = match.map(Number);
  return (
    major !== undefined &&
    minor !== undefined &&
    patch !== undefined &&
    (major > 0 || minor > 29 || (minor === 29 && patch >= 5))
  );
}

export function createHeadscalePolicyClient(
  connection: Readonly<Record<string, unknown>>,
  apiKey: string,
  options: PolicyClientOptions = {},
) {
  const { baseUrl, scope } = headscaleConnectionSchema.parse(connection);
  const base = new URL(baseUrl);
  base.pathname = `${base.pathname.replace(/\/+$/, "")}/`;
  const policy = new URL("api/v1/policy", base);
  const version = new URL("version", base);
  const request = createPolicyRequest(() => apiKey, options);
  const headers = { accept: "application/json" };

  async function read() {
    const response = await request(policy, { headers });
    const data = await readPolicyJson(response, policySchema);
    return { text: data.policy, updatedAt: data.updatedAt };
  }

  return createPolicyClient(scope.groups, true, read, async (snapshot, text) => {
    if (!snapshot.updatedAt) {
      throw new ConnectorError("permanent", "system_denied", "Headscale policy is read-only");
    }

    const versionResponse = await request(version, { headers });
    const server = await readPolicyJson(versionResponse, versionSchema);
    if (!supportsPolicyMembership(server.version)) {
      throw new ConnectorError(
        "permanent",
        "system_denied",
        "Headscale 0.29.5 or later is required",
      );
    }

    const latest = await read();
    if (latest.updatedAt !== snapshot.updatedAt || latest.text !== snapshot.text) return false;
    const response = await request(policy, {
      method: "PUT",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ policy: text }),
    });
    const saved = await readPolicyJson(response, policySchema);
    if (saved.policy !== text) {
      throw new ConnectorError(
        "retryable",
        "system_unavailable",
        "Headscale returned a different policy",
      );
    }
    return true;
  });
}
