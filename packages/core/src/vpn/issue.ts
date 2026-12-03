import { type AppConfig, parseMailbox, redactSecrets } from "@dopusk/config";
import type { ConnectorAccount, GrantOptions } from "@dopusk/connector-kit";
import {
  renderTunnelProfile,
  tunnelProfileSnapshotSchema,
  type VpnExternalRef,
  type VpnProfileEndpoint,
  vpnExternalRefSchema,
} from "@dopusk/connector-vpn/schema";
import type { DB } from "@dopusk/db";
import { sql, type Transaction } from "kysely";
import {
  AUDIT_ACTION,
  AUDIT_OBJECT_TYPE,
  type AuditLogger,
  audit,
  discardTransactionAuditLogs,
  flushTransactionAuditLogs,
} from "../audit";
import type { Clock } from "../clock";
import { readActiveGrantDevices } from "../grants/devices";
import {
  type OutboxHandlerContext,
  type OutboxService,
  type OutboxTaskFor,
  outboxIdempotencyKey,
  RetryOutboxRecovery,
  TaskError,
} from "../outbox";
import { readDefaultLanguage } from "../settings";
import { findVpnProfileEndpoint } from "./endpoint";
import { activeVpnDeviceCount, vpnGrantIsActive } from "./policy";

type ProfileTask = OutboxTaskFor<"issue_vpn_profile">;
type Devices = NonNullable<GrantOptions["devices"]>;

interface ProfileKeys {
  publicKey: string;
  privateKey: string;
  presharedKey: string;
  fingerprint: string;
}

export interface VpnProfileDelivery {
  to: string;
  locale: "en" | "ru";
  protocol: VpnProfileEndpoint["protocol"];
  profile: string;
  deviceId: string;
}

export interface VpnProfileOptions {
  systems: AppConfig["systems"];
  identitySystem: string;
  outbox: OutboxService;
  secretValues?: readonly string[];
  logger?: AuditLogger;
  generateKeys: () => ProfileKeys;
  apply: (
    systemCode: string,
    account: ConnectorAccount,
    ref: VpnExternalRef,
    devices: Devices,
    secretValues: readonly string[],
  ) => Promise<void>;
  send: (delivery: VpnProfileDelivery, signal: AbortSignal) => Promise<void>;
}

function deviceName(task: ProfileTask): string {
  return `VPN profile ${task.id}`;
}

function secretSafeFailure(error: unknown, message: string, secretValues: readonly string[]) {
  if (error instanceof TaskError) {
    const code = error.code === undefined ? undefined : redactSecrets(error.code, secretValues);
    return new TaskError(error.kind, message, { code });
  }
  return new TaskError("retryable", message);
}

async function lockGrant(trx: Transaction<DB>, task: ProfileTask) {
  const grant = await trx
    .selectFrom("access_grant")
    .select("person_id")
    .where("id", "=", task.grantId)
    .executeTakeFirstOrThrow();
  const person = await trx
    .selectFrom("person")
    .select(["id", "login", "status", "email"])
    .where("id", "=", grant.person_id)
    .forUpdate()
    .executeTakeFirstOrThrow();
  const lockedGrant = await trx
    .selectFrom("access_grant")
    .select(["status", "expires_at", "entitlement_id"])
    .where("id", "=", task.grantId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  return { grant: lockedGrant, person };
}

async function loadTarget(trx: Transaction<DB>, entitlementId: string) {
  const row = await trx
    .selectFrom("entitlement")
    .innerJoin("target_system", "target_system.id", "entitlement.system_id")
    .select([
      "target_system.id",
      "target_system.code",
      "target_system.connector_type",
      "entitlement.external_ref",
    ])
    .where("entitlement.id", "=", entitlementId)
    .forNoKeyUpdate("entitlement")
    .executeTakeFirstOrThrow();
  const ref = vpnExternalRefSchema.safeParse(row.external_ref);
  if (!ref.success || row.connector_type !== "vpn") {
    throw new TaskError("permanent", "Invalid VPN grant endpoint", {
      code: "vpn_endpoint_unknown",
    });
  }
  return { id: row.id, code: row.code, ref: ref.data };
}

function findDevice(trx: Transaction<DB>, task: ProfileTask) {
  return trx
    .selectFrom("vpn_device")
    .select(["id", "delivered_at"])
    .where("grant_id", "=", task.grantId)
    .where("origin", "=", "emailed")
    .where("name", "=", deviceName(task))
    .where("revoked_at", "is", null)
    .executeTakeFirst();
}

async function queueKeycloakInvitation(
  trx: Transaction<DB>,
  personId: string,
  options: VpnProfileOptions,
) {
  const account = await trx
    .selectFrom("external_account")
    .innerJoin("target_system", "target_system.id", "external_account.system_id")
    .select("external_account.system_id")
    .where("external_account.person_id", "=", personId)
    .where("external_account.disabled_at", "is", null)
    .where("target_system.code", "=", options.identitySystem)
    .where("target_system.connector_type", "=", "keycloak")
    .executeTakeFirst();
  if (!account) return;

  await options.outbox.enqueue(trx, {
    operation: "ensure_account",
    personId,
    systemId: account.system_id,
    idempotencyKey: `${outboxIdempotencyKey.ensureAccount(personId, account.system_id)}:vpn:invite`,
    payload: { resendEmail: true, onlyBeforeFirstLogin: true },
  });
}

async function loadAccount(
  trx: Transaction<DB>,
  systemId: string,
  person: { id: string; login: string },
): Promise<ConnectorAccount> {
  const account = await trx
    .selectFrom("external_account")
    .select(["external_id", "login"])
    .where("system_id", "=", systemId)
    .where("person_id", "=", person.id)
    .executeTakeFirst();
  return {
    externalId: account?.external_id ?? person.login,
    login: account?.login ?? person.login,
  };
}

async function applyDevices(
  options: VpnProfileOptions,
  target: Awaited<ReturnType<typeof loadTarget>>,
  account: ConnectorAccount,
  devices: Devices,
  secretValues: readonly string[],
) {
  try {
    await options.apply(target.code, account, target.ref, devices, secretValues);
  } catch (error) {
    throw secretSafeFailure(error, "VPN gateway update failed", secretValues);
  }
}

async function revokeUndeliveredVpnProfile(
  trx: Transaction<DB>,
  task: ProfileTask,
  clock: Clock,
  options: VpnProfileOptions,
  reapply: boolean,
): Promise<void> {
  const { grant, person } = await lockGrant(trx, task);
  const now = clock.now();
  if (!vpnGrantIsActive(grant, now)) return;
  const device = await findDevice(trx, task);
  if (device?.delivered_at || (!device && (!reapply || person.status === "disabled"))) return;

  const target = await loadTarget(trx, grant.entitlement_id);
  if (device) {
    await trx
      .updateTable("vpn_device")
      .set({ revoked_at: now })
      .where("id", "=", device.id)
      .execute();
  }
  const devices = await readActiveGrantDevices(trx, task.grantId);
  const account = await loadAccount(trx, target.id, person);
  await applyDevices(options, target, account, devices, options.secretValues ?? []);
}

export async function recoverUndeliveredVpnProfile(
  trx: Transaction<DB>,
  task: ProfileTask,
  clock: Clock,
  options: VpnProfileOptions,
  reapply: boolean,
): Promise<void> {
  // Keep the failure notification when the gateway cannot confirm revocation.
  await sql`SAVEPOINT revoke_undelivered_profile`.execute(trx);
  let recoveryError: TaskError | undefined;
  try {
    await revokeUndeliveredVpnProfile(trx, task, clock, options, reapply);
  } catch (error) {
    if (!(error instanceof TaskError)) throw error;
    await sql`ROLLBACK TO SAVEPOINT revoke_undelivered_profile`.execute(trx);
    recoveryError = error;
  }
  await sql`RELEASE SAVEPOINT revoke_undelivered_profile`.execute(trx);
  if (recoveryError) throw new RetryOutboxRecovery(recoveryError);
}

function toIpv4Number(address: string): number {
  return address.split(".").reduce((number, octet) => number * 256 + Number(octet), 0);
}

async function allocateAddress(
  trx: Transaction<DB>,
  target: Awaited<ReturnType<typeof loadTarget>>,
  pool: string,
): Promise<string> {
  const [address = "", prefix] = pool.split("/");
  const size = 2 ** (32 - Number(prefix));
  const network = Math.floor(toIpv4Number(address) / size) * size;
  const reserved = size > 2 ? 1 : 0;
  let candidate = network + reserved;
  const last = network + size - 1 - reserved;
  const active = await trx
    .selectFrom("vpn_device")
    .select(sql<string>`host(address)`.as("address"))
    .where("system_id", "=", target.id)
    .where("endpoint", "=", target.ref.object)
    .where("revoked_at", "is", null)
    .where(sql<boolean>`host(address)::inet <<= ${pool}::inet`)
    .orderBy(sql`host(address)::inet`)
    .execute();

  for (const row of active) {
    const occupied = toIpv4Number(row.address);
    if (occupied > candidate) break;
    if (occupied === candidate) candidate += 1;
  }
  if (candidate > last) {
    throw new TaskError("permanent", "VPN address pool is exhausted", {
      code: "vpn_address_pool_exhausted",
    });
  }
  return [24, 16, 8, 0].map((shift) => (candidate >>> shift) & 255).join(".");
}

async function isCurrentAttempt(trx: Transaction<DB>, task: ProfileTask, attempt: number) {
  const row = await trx
    .selectFrom("outbox_task")
    .select("id")
    .where("id", "=", task.id)
    .where("status", "=", "queued")
    .where("attempts", "=", attempt)
    .forUpdate()
    .executeTakeFirst();
  return row !== undefined;
}

export async function issueVpnProfile(
  task: ProfileTask,
  { db, clock, signal, attempt }: OutboxHandlerContext,
  options: VpnProfileOptions,
): Promise<{ deviceId: string } | undefined> {
  if (attempt > 1) {
    await db.transaction().execute(async (trx) => {
      if (!(await isCurrentAttempt(trx, task, attempt))) return;
      signal.throwIfAborted();
      // A killed worker can leave an applied peer even though its database transaction rolled back.
      await revokeUndeliveredVpnProfile(trx, task, clock, options, true);
    });
  }

  let transaction: Transaction<DB> | undefined;
  try {
    const outcome = await db.transaction().execute(async (trx) => {
      transaction = trx;
      if (!(await isCurrentAttempt(trx, task, attempt))) return;
      const { grant, person } = await lockGrant(trx, task);
      if (person.status === "disabled" || !vpnGrantIsActive(grant, clock.now())) return;
      const previous = await findDevice(trx, task);
      if (previous?.delivered_at) return { deviceId: previous.id };

      const email = person.email === null ? undefined : parseMailbox(person.email)?.address;
      if (!email) {
        throw new TaskError("permanent", "VPN profile recipient is unavailable", {
          code: "recipient_unavailable",
        });
      }
      const target = await loadTarget(trx, grant.entitlement_id);
      const system = options.systems.find(({ code }) => code === target.code);
      const settings = findVpnProfileEndpoint(system?.connection, target.ref.object);
      if (!settings) {
        throw new TaskError("permanent", "VPN profile settings are unavailable", {
          code: "vpn_endpoint_unknown",
        });
      }
      const activeDevices = await activeVpnDeviceCount(
        trx,
        person.id,
        target.id,
        target.ref.object,
      );
      if (activeDevices >= settings.maxDevicesPerPerson) {
        throw new TaskError("permanent", "VPN device limit reached", { code: "vpn_device_limit" });
      }

      const snapshot = await trx
        .selectFrom("external_object")
        .select("attrs")
        .where("system_id", "=", target.id)
        .where("kind", "=", "group")
        .where("parent_external_id", "=", "")
        .where("external_id", "=", target.ref.object)
        .executeTakeFirst();
      const parsed = tunnelProfileSnapshotSchema.safeParse(snapshot?.attrs);
      if (!parsed.success || parsed.data.protocol !== settings.protocol) {
        throw new TaskError("retryable", "VPN server snapshot is unavailable", {
          code: "system_unavailable",
        });
      }

      const address = await allocateAddress(trx, target, settings.addressPool);
      const keys = options.generateKeys();
      const secretValues = [...(options.secretValues ?? []), keys.privateKey, keys.presharedKey];
      const profile = renderTunnelProfile({
        ...settings,
        ...keys,
        address,
        server: parsed.data.server,
      });
      const device = await trx
        .insertInto("vpn_device")
        .values({
          grant_id: task.grantId,
          person_id: person.id,
          system_id: target.id,
          endpoint: target.ref.object,
          protocol: settings.protocol,
          name: deviceName(task),
          origin: "emailed",
          public_key: keys.publicKey,
          address,
          created_at: clock.now(),
        })
        .onConflict((conflict) =>
          conflict
            .columns(["system_id", "endpoint", "public_key"])
            .where("revoked_at", "is", null)
            .doNothing(),
        )
        .returning("id")
        .executeTakeFirst();
      if (!device) {
        throw new TaskError("retryable", "VPN public key is already in use", {
          code: "vpn_key_in_use",
        });
      }
      const { id } = device;

      const devices = await readActiveGrantDevices(trx, task.grantId);
      const account = await loadAccount(trx, target.id, person);
      signal.throwIfAborted();
      await applyDevices(
        options,
        target,
        account,
        devices.map((device) =>
          device.id === id ? { ...device, presharedKey: keys.presharedKey } : device,
        ),
        secretValues,
      );

      const auth = await trx
        .selectFrom("auth_user")
        .select("locale")
        .where("person_id", "=", person.id)
        .executeTakeFirst();
      const locale =
        auth?.locale === "ru" || auth?.locale === "en"
          ? auth.locale
          : await readDefaultLanguage(trx);
      try {
        signal.throwIfAborted();
        await options.send(
          { to: email, locale, protocol: settings.protocol, profile, deviceId: id },
          signal,
        );
      } catch (error) {
        return { failure: secretSafeFailure(error, "VPN profile delivery failed", secretValues) };
      }

      await trx
        .updateTable("vpn_device")
        .set({ delivered_at: clock.now() })
        .where("id", "=", id)
        .execute();
      if (!auth) await queueKeycloakInvitation(trx, person.id, options);
      await audit(
        trx,
        { kind: "system", login: "worker" },
        {
          action: AUDIT_ACTION.VPN_PROFILE_ISSUED,
          objectType: AUDIT_OBJECT_TYPE.VPN_DEVICE,
          objectId: Number(id),
          details: {
            taskId: task.id,
            grantId: task.grantId,
            endpoint: target.ref.object,
            keyFingerprint: keys.fingerprint,
            recipientDomain: email.slice(email.lastIndexOf("@") + 1).toLowerCase(),
            ...(task.requestedBy === null ? {} : { requestedBy: task.requestedBy }),
          },
        },
        { clock, secretValues },
      );

      const result = { deviceId: id };
      await trx
        .updateTable("outbox_task")
        .set({
          status: "done",
          result,
          finished_at: clock.now(),
          last_error: null,
        })
        .where("id", "=", task.id)
        .execute();
      return result;
    });

    if (outcome && "failure" in outcome) throw outcome.failure;
    if (transaction) flushTransactionAuditLogs(transaction, options.logger);
    return outcome;
  } catch (error) {
    if (transaction) discardTransactionAuditLogs(transaction);
    throw error;
  }
}
