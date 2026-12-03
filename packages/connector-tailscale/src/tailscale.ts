import { ConnectorError } from "@dopusk/connector-kit";
import { z } from "zod";
import { createPolicyClient } from "./client";
import {
  assertResponseOk,
  createPolicyRequest,
  type PolicyClientOptions,
  readPolicyJson,
} from "./http";
import { tailscaleConnectionSchema } from "./schema";

const settingsSchema = z.object({ aclsExternallyManagedOn: z.boolean() });

export function createTailscalePolicyClient(
  connection: Readonly<Record<string, unknown>>,
  getAccessToken: () => Promise<string>,
  options: PolicyClientOptions = {},
) {
  const { tailnet, scope } = tailscaleConnectionSchema.parse(connection);
  const base = `https://api.tailscale.com/api/v2/tailnet/${encodeURIComponent(tailnet)}`;
  const acl = new URL(`${base}/acl`);
  const settings = new URL(`${base}/settings`);
  const request = createPolicyRequest(getAccessToken, options);

  return createPolicyClient(
    scope.groups,
    false,
    async () => {
      const response = await request(acl, { headers: { accept: "application/hujson" } });
      await assertResponseOk(response);
      const text = await response
        .arrayBuffer()
        .then((body) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body))
        .catch(() => {
          throw new ConnectorError(
            "retryable",
            "system_unavailable",
            "Invalid Tailscale policy response",
          );
        });
      return { text, etag: response.headers.get("etag") };
    },
    async ({ etag }, text) => {
      if (
        !etag ||
        !/^(?:"[^"]+"|[a-zA-Z0-9._:-]+)$/.test(etag) ||
        etag === "ts-default" ||
        etag === '"ts-default"'
      ) {
        throw new ConnectorError(
          "retryable",
          "system_unavailable",
          "Missing a usable Tailscale policy ETag",
        );
      }
      const settingsResponse = await request(settings, { headers: { accept: "application/json" } });
      const { aclsExternallyManagedOn } = await readPolicyJson(settingsResponse, settingsSchema);
      if (aclsExternallyManagedOn) {
        throw new ConnectorError(
          "permanent",
          "system_denied",
          "Tailscale policy is managed externally",
        );
      }
      const response = await request(acl, {
        method: "POST",
        headers: {
          accept: "application/hujson",
          "content-type": "application/hujson",
          "if-match": etag,
        },
        body: text,
      });
      if (response.status === 412) {
        await response.body?.cancel();
        return false;
      }
      await assertResponseOk(response);
      await response.body?.cancel();
      return true;
    },
  );
}
