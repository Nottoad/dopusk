import type { GrantOptions } from "@dopusk/connector-kit";
import type { DB } from "@dopusk/db";
import type { Insertable, Transaction } from "kysely";
import { externalObject } from "../catalog/external-ref";

type GrantDevice = NonNullable<GrantOptions["devices"]>[number];

export async function insertGrantDevice(
  trx: Transaction<DB>,
  device: Insertable<DB["vpn_device"]>,
) {
  const grant = await trx
    .selectFrom("access_grant")
    .innerJoin("entitlement", "entitlement.id", "access_grant.entitlement_id")
    .select(["access_grant.person_id", "entitlement.system_id", "entitlement.external_ref"])
    .where("access_grant.id", "=", String(device.grant_id))
    .forShare()
    .executeTakeFirst();
  if (
    !grant ||
    grant.person_id !== String(device.person_id) ||
    grant.system_id !== String(device.system_id) ||
    externalObject(grant.external_ref) !== device.endpoint
  ) {
    throw new Error(`VPN device does not match grant ${device.grant_id}`);
  }

  return trx.insertInto("vpn_device").values(device).returning("id").executeTakeFirstOrThrow();
}

export async function readActiveGrantDevices(
  trx: Transaction<DB>,
  grantId: string,
): Promise<GrantDevice[]> {
  const rows = await trx
    .selectFrom("vpn_device")
    .leftJoin("vpn_profile_pickup", "vpn_profile_pickup.device_id", "vpn_device.id")
    .select([
      "vpn_device.id",
      "vpn_device.protocol",
      "vpn_device.public_key",
      "vpn_device.address",
      "vpn_device.cert_serial",
      "vpn_device.cert_not_after",
      "vpn_device.origin",
      "vpn_device.delivered_at",
      "vpn_profile_pickup.device_id as pickup_device_id",
    ])
    .where("vpn_device.grant_id", "=", grantId)
    .where("vpn_device.revoked_at", "is", null)
    .orderBy("vpn_device.id")
    .$narrowType<{ protocol: GrantDevice["protocol"] }>()
    .execute();

  return rows.map(
    ({
      id,
      protocol,
      public_key,
      address,
      cert_serial,
      cert_not_after,
      origin,
      delivered_at,
      pickup_device_id,
    }) => {
      if (protocol === "openvpn") {
        return {
          id,
          protocol,
          ...(public_key !== null ? { publicKey: public_key } : {}),
          ...(cert_serial !== null && cert_not_after !== null
            ? { certificate: { serial: cert_serial, notAfter: cert_not_after } }
            : {}),
        };
      }

      if (public_key === null || address === null) {
        throw new Error(`VPN device ${id} is missing its public key or address`);
      }
      return {
        id,
        protocol,
        publicKey: public_key,
        address,
        ...(origin === "browser" && delivered_at === null && pickup_device_id === null
          ? { reserved: true }
          : {}),
      };
    },
  );
}

export async function revokeGrantDevices(
  trx: Transaction<DB>,
  grantId: string,
  revokedAt: Date,
): Promise<void> {
  await trx
    .updateTable("vpn_device")
    .set({ revoked_at: revokedAt })
    .where("grant_id", "=", grantId)
    .where("revoked_at", "is", null)
    .execute();
}
