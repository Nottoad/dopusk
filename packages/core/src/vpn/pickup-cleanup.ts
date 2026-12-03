import type { DopuskDatabase } from "@dopusk/db";
import type { Clock } from "../clock";
import type { OutboxService } from "../outbox";

export const VPN_PICKUP_TTL_MS = 5 * 60_000;

export async function cleanUpVpnPickups(
  db: DopuskDatabase,
  { clock, outbox }: { clock: Clock; outbox: OutboxService },
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const now = clock.now();
    const cutoff = new Date(now.getTime() - VPN_PICKUP_TTL_MS);
    const stale = trx
      .selectFrom("vpn_device")
      .where("origin", "=", "browser")
      .where("delivered_at", "is", null)
      .where("revoked_at", "is", null)
      .where("created_at", "<=", cutoff);

    const grants = await trx
      .selectFrom("access_grant")
      .select("id")
      .where(({ exists }) =>
        exists(stale.select("vpn_device.id").whereRef("grant_id", "=", "access_grant.id")),
      )
      .orderBy("id")
      .forNoKeyUpdate()
      .skipLocked()
      .execute();

    await trx.deleteFrom("vpn_profile_pickup").where("expires_at", "<=", now).execute();
    if (grants.length === 0) return;

    const devices = await trx
      .updateTable("vpn_device")
      .set({ revoked_at: now })
      .where("id", "in", stale.select("id"))
      .where(
        "grant_id",
        "in",
        grants.map(({ id }) => id),
      )
      .where("delivered_at", "is", null)
      .where("revoked_at", "is", null)
      .returning(["id", "grant_id"])
      .execute();
    for (const device of devices) {
      await outbox.enqueue(trx, {
        operation: "sync_grant",
        grantId: device.grant_id,
        idempotencyKey: `sync_grant:${device.grant_id}:vpn_device:${device.id}`,
      });
    }
  });
}
