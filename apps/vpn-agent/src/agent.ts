import type {
  AgentErrorCode,
  AgentInfo,
  AgentMembers,
  AgentMutation,
  TunnelCredential,
  TunnelServer,
} from "@dopusk/connector-vpn/schema";
import type { TunnelEndpoint } from "./config";
import {
  createTunnelDriver,
  type LivePeer,
  type RunTunnelCommand,
  type TunnelDriver,
} from "./drivers/tunnel";
import type { EndpointState, PrivateCredential, StateStore } from "./state";

export class AgentError extends Error {
  readonly code: AgentErrorCode;

  constructor(code: AgentErrorCode) {
    super(code);
    this.code = code;
  }
}

function credentialConflict(peers: readonly LivePeer[], peer: PrivateCredential) {
  return peers.some(
    ({ publicKey, allowedIps }) =>
      publicKey !== peer.publicKey && allowedIps.includes(`${peer.address}/32`),
  );
}

function endpointState(
  endpoints: readonly EndpointState[],
  endpoint: TunnelEndpoint,
): EndpointState {
  const saved = endpoints.find(({ interface: name }) => name === endpoint.interface);
  if (!saved) {
    return { interface: endpoint.interface, protocol: endpoint.protocol, members: [], revoked: [] };
  }
  if (saved.protocol !== endpoint.protocol) throw new Error("Tunnel protocol differs from state");
  return saved;
}

function reconcile(driver: TunnelDriver, state: EndpointState, live: readonly LivePeer[]) {
  const previous = new Map(live.map((peer) => [peer.publicKey, peer]));
  const revoked = new Set(state.revoked);
  const remaining = live.filter(({ publicKey }) => !revoked.has(publicKey));
  const remove = live
    .filter(({ publicKey }) => revoked.has(publicKey))
    .map(({ publicKey }) => publicKey);
  const upsert = state.members
    .flatMap(({ credentials }) => credentials)
    .filter((peer) => {
      const current = previous.get(peer.publicKey);
      return (
        !credentialConflict(remaining, peer) &&
        (current?.allowedIps.length !== 1 ||
          current.allowedIps[0] !== `${peer.address}/32` ||
          current.presharedKey !== peer.presharedKey)
      );
    });
  return driver.apply(upsert, remove);
}

export function createAgent(
  version: string,
  endpoints: readonly TunnelEndpoint[],
  store: StateStore,
  run: RunTunnelCommand,
) {
  const drivers = new Map(
    endpoints.map((endpoint) => [endpoint.id, createTunnelDriver(endpoint, run)]),
  );

  function findEndpoint(id: string) {
    const endpoint = endpoints.find((candidate) => candidate.id === id);
    const driver = drivers.get(id);
    if (!endpoint || !driver) throw new AgentError("endpoint_unknown");
    return { endpoint, driver };
  }

  async function members(id: string): Promise<AgentMembers> {
    const { endpoint, driver } = findEndpoint(id);
    return store.use(async (state) => {
      const saved = endpointState(state.endpoints, endpoint);
      const accounts = new Map(
        saved.members.flatMap(({ account, credentials }) =>
          credentials.map(({ publicKey }) => [publicKey, account] as const),
        ),
      );
      const result: AgentMembers = [];
      const managed = new Map<string, AgentMembers[number]>();
      for (const peer of await driver.peers()) {
        const account = accounts.get(peer.publicKey);
        const credential = driver.publicPeer(peer);
        if (account === undefined) {
          result.push({ account: null, credentials: [credential] });
          continue;
        }
        let member = managed.get(account);
        if (!member) {
          member = { account, credentials: [] };
          managed.set(account, member);
          result.push(member);
        }
        member.credentials.push(credential);
      }
      return result;
    });
  }

  async function replace(
    id: string,
    account: string,
    desired: readonly TunnelCredential[],
    preservePublicKeys: readonly string[] = [],
  ): Promise<AgentMutation> {
    const { endpoint, driver } = findEndpoint(id);
    if (endpoint.mode === "readOnly") throw new AgentError("read_only");
    return store.use(async (state, persist) => {
      const saved = endpointState(state.endpoints, endpoint);
      const revoked = new Set(saved.revoked);
      if (desired.some(({ publicKey }) => revoked.has(publicKey))) {
        throw new AgentError("credential_revoked");
      }
      const previous =
        saved.members.find((member) => member.account === account)?.credentials ?? [];
      const others = saved.members.filter((member) => member.account !== account);
      const preserve = new Set(preservePublicKeys);
      if (desired.some(({ publicKey }) => preserve.has(publicKey))) {
        throw new AgentError("invalid_request");
      }
      const requested = [
        ...desired,
        ...previous.filter(({ publicKey }) => preserve.has(publicKey)),
      ];
      const requestedKeys = new Set(requested.map(({ publicKey }) => publicKey));
      const requestedAddresses = new Set(requested.map(({ address }) => address));
      if (requested.length !== requestedKeys.size || requested.length !== requestedAddresses.size) {
        throw new AgentError("invalid_request");
      }
      if (
        others.some(({ credentials }) =>
          credentials.some(
            ({ publicKey, address }) =>
              requestedKeys.has(publicKey) || requestedAddresses.has(address),
          ),
        )
      ) {
        throw new AgentError("credential_in_use");
      }

      const live = await driver.peers();
      for (const { publicKey } of previous) {
        if (!requestedKeys.has(publicKey)) revoked.add(publicKey);
      }
      const remaining = live.filter(({ publicKey }) => !revoked.has(publicKey));
      const previousByKey = new Map(previous.map((peer) => [peer.publicKey, peer]));
      const liveByKey = new Map(remaining.map((peer) => [peer.publicKey, peer]));
      const credentials = requested.map((peer) => {
        const old = previousByKey.get(peer.publicKey);
        const current = liveByKey.get(peer.publicKey);
        const presharedKey = peer.presharedKey ?? old?.presharedKey ?? current?.presharedKey;
        if (!presharedKey) throw new AgentError("preshared_key_required");
        if (
          !old &&
          current &&
          (current.allowedIps.length !== 1 ||
            current.allowedIps[0] !== `${peer.address}/32` ||
            current.presharedKey !== presharedKey)
        ) {
          throw new AgentError("credential_in_use");
        }
        const resolved = { ...peer, presharedKey };
        if (credentialConflict(remaining, resolved)) throw new AgentError("credential_in_use");
        return resolved;
      });
      const changed =
        previous.length !== credentials.length ||
        credentials.some((peer) => {
          const old = previousByKey.get(peer.publicKey);
          return old?.address !== peer.address || old.presharedKey !== peer.presharedKey;
        });
      const next = {
        ...saved,
        members: credentials.length ? [...others, { account, credentials }] : others,
        revoked: [...revoked],
      };
      const save = (endpointState: EndpointState) =>
        persist({
          endpoints: [
            ...state.endpoints.filter(({ interface: name }) => name !== endpoint.interface),
            endpointState,
          ],
        });

      // Persist tombstones before touching the interface, including when a set fails partway.
      if (changed) await save(next);
      if (await reconcile(driver, next, live)) {
        await save({ ...next, lastAppliedAt: new Date().toISOString() });
      }
      return { result: changed ? "changed" : "already" };
    });
  }

  async function restore(endpoint: TunnelEndpoint) {
    if (endpoint.mode === "readOnly") return;
    const { driver } = findEndpoint(endpoint.id);
    await store.use(async (state, persist) => {
      const saved = endpointState(state.endpoints, endpoint);
      if (saved.members.length === 0 && saved.revoked.length === 0) return;
      if (await reconcile(driver, saved, await driver.peers())) {
        await persist({
          endpoints: [
            ...state.endpoints.filter(({ interface: name }) => name !== endpoint.interface),
            { ...saved, lastAppliedAt: new Date().toISOString() },
          ],
        });
      }
    });
  }

  return {
    members,
    replace,
    async info(): Promise<AgentInfo> {
      const state = await store.use(async (saved) => saved);
      const result: AgentInfo["endpoints"] = await Promise.all(
        endpoints.map(async (endpoint) => {
          const { driver } = findEndpoint(endpoint.id);
          const { lastAppliedAt } = endpointState(state.endpoints, endpoint);
          let server: TunnelServer | null = null;
          try {
            server = await driver.info();
          } catch {
            // Report the other endpoints even when this interface is down.
          }
          return {
            id: endpoint.id,
            protocol: endpoint.protocol,
            mode: endpoint.mode,
            server,
            health: { interface: server ? "ok" : "unavailable", lastAppliedAt },
          };
        }),
      );
      return { version, endpoints: result };
    },
    async restore(name: string) {
      const endpoint = endpoints.find(({ interface: candidate }) => candidate === name);
      if (!endpoint) throw new AgentError("endpoint_unknown");
      await restore(endpoint);
    },
    async reconcileAll(onFailure: () => void) {
      for (const endpoint of endpoints) {
        try {
          await restore(endpoint);
        } catch {
          onFailure();
        }
      }
    },
  };
}

export type Agent = ReturnType<typeof createAgent>;
