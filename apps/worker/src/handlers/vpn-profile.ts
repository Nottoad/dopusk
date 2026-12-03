import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import type { AppConfig } from "@dopusk/config";
import { renderProfileQrPng } from "@dopusk/connector-vpn";
import {
  createOutbox,
  issueVpnProfile,
  type OutboxRegistry,
  recoverUndeliveredVpnProfile,
  TaskError,
  type VpnProfileOptions,
  type WorkerLogger,
} from "@dopusk/core";
import { createSecretEmailSender, type Notifier, type VpnProfileEmail } from "@dopusk/notify";
import type { PgBoss } from "pg-boss";
import { type SystemConnectorDeps, toTaskError } from "./common";

type ProfileSender = (message: VpnProfileEmail, signal: AbortSignal) => Promise<void>;

interface VpnProfileHandlerDeps extends SystemConnectorDeps {
  config: AppConfig;
  boss: PgBoss;
  notifier: Notifier;
  logger?: WorkerLogger;
  sendProfile?: ProfileSender;
  onSecretRejected: (systemCode: string, error: unknown) => Promise<void>;
}

function generateKeys() {
  const pair = generateKeyPairSync("x25519");
  const { x } = pair.publicKey.export({ format: "jwk" });
  const { d } = pair.privateKey.export({ format: "jwk" });
  if (!x || !d) throw new Error("Cannot export the generated VPN key pair");
  const publicBytes = Buffer.from(x, "base64url");
  return {
    publicKey: publicBytes.toString("base64"),
    privateKey: Buffer.from(d, "base64url").toString("base64"),
    presharedKey: randomBytes(32).toString("base64"),
    fingerprint: createHash("sha256").update(publicBytes).digest("hex"),
  };
}

export function registerVpnProfileHandler(
  registry: OutboxRegistry,
  deps: VpnProfileHandlerDeps,
): void {
  let sender = deps.sendProfile;
  const options: VpnProfileOptions = {
    systems: deps.config.systems,
    identitySystem: deps.config.auth.identitySystem,
    outbox: createOutbox({ boss: deps.boss, outboxConfig: deps.config.outbox }),
    logger: deps.logger,
    secretValues: deps.secretValues,
    generateKeys,
    async apply(systemCode, account, ref, devices, secretValues) {
      try {
        await deps.resolveConnector(systemCode).grant(account, ref, { devices });
      } catch (error) {
        await deps.onSecretRejected(systemCode, error);
        toTaskError(error, secretValues, systemCode);
      }
    },
    async send({ protocol, deviceId, to, locale, profile }, signal) {
      if (!sender) {
        const email = deps.config.notify.email;
        if (!email?.enabled || email.from === undefined || email.smtp === undefined) {
          throw new TaskError("permanent", "Email delivery is not enabled", {
            code: "smtp_not_configured",
          });
        }
        sender = createSecretEmailSender(
          { env: deps.config.env, from: email.from, smtp: email.smtp },
          { password: deps.config.secrets.smtpPassword },
        ).sendVpnProfile;
      }

      await sender(
        {
          to,
          locale,
          protocol: protocol === "wireguard" ? "wg" : "awg",
          profile,
          qrPng: renderProfileQrPng(profile),
          messageId: `<vpn-profile-${deviceId}@${new URL(deps.config.app.baseUrl).hostname}>`,
        },
        signal,
      );
    },
  };
  registry.register("issue_vpn_profile", {
    execute: (task, ctx) => {
      if (task.payload?.delivery !== "email") {
        throw new TaskError("permanent", "Unsupported VPN profile delivery", {
          code: "vpn_profile_delivery_unsupported",
        });
      }
      return issueVpnProfile(task, ctx, options);
    },
    async onFailure(trx, task, failure, { clock }) {
      if (task.payload?.delivery !== "email") return;
      const entitlement = await trx
        .selectFrom("access_grant")
        .innerJoin("entitlement", "entitlement.id", "access_grant.entitlement_id")
        .select(["entitlement.id", "entitlement.name"])
        .where("access_grant.id", "=", task.grantId)
        .executeTakeFirstOrThrow();
      await deps.notifier.notify(trx, {
        event: "vpn.profile_failed",
        dedupeKey: `vpn.profile_failed:${task.id}`,
        payload: {
          entitlementId: entitlement.id,
          resource: entitlement.name,
          occurredAt: clock.now().toISOString(),
          reasonCode: failure.code ?? "unknown",
        },
      });
      return recoverUndeliveredVpnProfile(trx, task, clock, options, failure.kind === "retryable");
    },
  });
}
