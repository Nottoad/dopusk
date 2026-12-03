import { describe, expect, test } from "bun:test";
import type { Server } from "node:https";
import type { AddressInfo } from "node:net";
import { createAgentServer } from "../src/server";
import { certificate, fixture, peer } from "./fixture";

const agentCert = certificate("gateway");
const workerCert = certificate("worker-1");
const nextCert = certificate("worker-2");
const stranger = certificate("stranger");

async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Invalid listening address");
  return `https://127.0.0.1:${(address satisfies AddressInfo).port}`;
}

async function stop(server: Server) {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

function request(url: string, init?: RequestInit, client: Partial<typeof workerCert> = workerCert) {
  return fetch(url, {
    ...init,
    keepalive: false,
    tls: { ...client, ca: agentCert.cert },
  });
}

describe("VPN agent mTLS routes", () => {
  test("accepts both pinned certificates and rejects missing and foreign certificates", async () => {
    const f = await fixture();
    const server = createAgentServer(
      f.agent,
      {
        ...agentCert,
        trustedClients: [workerCert.cert, nextCert.cert].join("\n"),
      },
      () => {},
    );
    try {
      const url = `${await listen(server)}/v1/info`;
      for (const client of [workerCert, nextCert]) {
        const response = await request(url, undefined, client);
        expect(response.status).toBe(200);
        await response.arrayBuffer();
      }
      const acceptedRequests = f.calls.length;
      await expect(request(url, undefined, {})).rejects.toThrow();
      await expect(request(url, undefined, stranger)).rejects.toThrow();
      expect(f.calls).toHaveLength(acceptedRequests);
    } finally {
      await stop(server);
      await f.close();
    }
  });

  test("refuses a bundle where different client certificates share a subject", async () => {
    const f = await fixture();
    try {
      const repeated = certificate("worker-1");
      expect(() =>
        createAgentServer(
          f.agent,
          {
            ...agentCert,
            trustedClients: [workerCert.cert, repeated.cert].join("\n"),
          },
          () => {},
        ),
      ).toThrow("Duplicate client certificate subject");
    } finally {
      await f.close();
    }
  });

  test("converges PUT, treats absent DELETE as already, and refuses a revoked peer", async () => {
    const f = await fixture();
    const server = createAgentServer(
      f.agent,
      { ...agentCert, trustedClients: workerCert.cert },
      () => {},
    );
    try {
      const url = `${await listen(server)}/v1/endpoints/wg/members/participant%40example.com`;
      const credential = peer();
      const put = { method: "PUT", body: JSON.stringify({ credentials: [credential] }) };
      const absent = await request(url, { method: "DELETE" });
      expect(await absent.json()).toEqual({ result: "already" });
      expect(f.setCalls()).toHaveLength(0);
      const added = await request(url, put);
      expect(await added.json()).toEqual({ result: "changed" });
      const repeated = await request(url, {
        method: "PUT",
        body: JSON.stringify({
          credentials: [{ address: credential.address, publicKey: credential.publicKey }],
        }),
      });
      expect(await repeated.json()).toEqual({ result: "already" });
      expect(f.setCalls()).toHaveLength(1);
      const removed = await request(url, { method: "DELETE" });
      expect(await removed.json()).toEqual({ result: "changed" });
      const replay = await request(url, put);
      expect(replay.status).toBe(409);
      expect(await replay.json()).toEqual({ code: "credential_revoked" });
      expect(f.setCalls()).toHaveLength(2);
    } finally {
      await stop(server);
      await f.close();
    }
  });

  test("readOnly serves snapshots and rejects PUT and DELETE without calling set", async () => {
    const f = await fixture("readOnly");
    const server = createAgentServer(
      f.agent,
      { ...agentCert, trustedClients: workerCert.cert },
      () => {},
    );
    try {
      const { publicKey, address, presharedKey } = peer();
      f.peers.set(publicKey, { publicKey, allowedIps: [`${address}/32`], presharedKey });
      const members = `${await listen(server)}/v1/endpoints/wg/members`;
      const snapshot = await request(members);
      expect(await snapshot.json()).toEqual([
        { account: null, credentials: [{ publicKey, address, hasPsk: true }] },
      ]);
      for (const init of [
        {
          method: "PUT",
          body: JSON.stringify({ credentials: [{ publicKey, address, presharedKey }] }),
        },
        { method: "DELETE" },
      ]) {
        const response = await request(`${members}/participant`, init);
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ code: "read_only" });
      }
      expect(f.setCalls()).toEqual([]);
    } finally {
      await stop(server);
      await f.close();
    }
  });
});
