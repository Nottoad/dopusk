import { z } from "zod";
import { isoDatetimeSchema, positiveIdSchema } from "../common";

export const sendVpnProfileBodySchema = z.strictObject({}).optional();

export const vpnDeviceSchema = z.object({
  id: positiveIdSchema,
  grantId: positiveIdSchema,
  systemCode: z.string(),
  endpoint: z.string(),
  protocol: z.enum(["wireguard", "amneziawg", "openvpn"]),
  name: z.string(),
  origin: z.enum(["browser", "own_key", "emailed", "imported"]),
  publicKey: z.string().optional(),
  address: z.ipv4().optional(),
  hasPsk: z.boolean().optional(),
  lastSeenAt: isoDatetimeSchema.optional(),
  certNotAfter: isoDatetimeSchema.optional(),
  createdAt: isoDatetimeSchema,
  deliveredAt: isoDatetimeSchema.optional(),
});
export type VpnDevice = z.infer<typeof vpnDeviceSchema>;

const vpnEndpointSchema = z.object({
  protocol: z.enum(["wireguard", "amneziawg"]),
  publicKey: z.string(),
  listenPort: z.int().min(1).max(65535),
  awg: z
    .partialRecord(
      z.enum(["jc", "jmin", "jmax", "s1", "s2", "h1", "h2", "h3", "h4"]),
      z.int().min(0).max(0xffffffff),
    )
    .optional(),
  publicAddress: z.string(),
  routes: z.array(z.union([z.cidrv4(), z.cidrv6()])),
  dns: z.array(z.union([z.ipv4(), z.ipv6()])).optional(),
  keepalive: z.int().min(0).max(65535).optional(),
});

export const vpnDevicesResponseSchema = z.object({ items: z.array(vpnDeviceSchema) });
export type VpnDevicesResponse = z.infer<typeof vpnDevicesResponseSchema>;

export const vpnGrantDevicesResponseSchema = vpnDevicesResponseSchema.extend({
  endpoint: vpnEndpointSchema.optional(),
});
export type VpnGrantDevicesResponse = z.infer<typeof vpnGrantDevicesResponseSchema>;
