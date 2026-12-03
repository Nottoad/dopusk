import { z } from "zod";

export const vpnEndpointIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/);
export const vpnAccountSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[^\s\p{Cc}]+$/u)
  .refine((value) => value !== "." && value !== "..");

export const vpnEndpointModeSchema = z.enum(["readOnly", "enforce"]);
export const tunnelProtocolSchema = z.enum(["wireguard", "amneziawg"]);
const tunnelKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/)
  .refine((value) => value !== `${"A".repeat(43)}=`);

export const tunnelPublicKeySchema = tunnelKeySchema;
export const tunnelPresharedKeySchema = tunnelKeySchema;

const tunnelCredentialFields = { publicKey: tunnelPublicKeySchema, address: z.ipv4() };
const openVpnCredentialFields = {
  serial: z.string().regex(/^[0-9A-Fa-f]+$/),
  commonName: z.string().min(1),
  notAfter: z.iso.datetime(),
};

export const tunnelCredentialSchema = z.strictObject({
  ...tunnelCredentialFields,
  presharedKey: tunnelPresharedKeySchema.optional(),
});
const openVpnCredentialSchema = z.strictObject(openVpnCredentialFields);

export const agentTunnelPutSchema = z.strictObject({
  credentials: z.array(tunnelCredentialSchema),
});
export const agentOpenVpnPutSchema = z.strictObject({
  credentials: z.array(openVpnCredentialSchema),
});

const tunnelMemberCredentialSchema = z.object({
  publicKey: tunnelPublicKeySchema,
  address: z.string().nullable(),
  hasPsk: z.boolean(),
  lastSeenAt: z.iso.datetime().optional(),
});

const openVpnMemberCredentialSchema = z.object({
  ...openVpnCredentialFields,
  lastSeenAt: z.iso.datetime().optional(),
});

export const agentMembersSchema = z.array(
  z.object({
    account: vpnAccountSchema.nullable(),
    credentials: z.array(z.union([tunnelMemberCredentialSchema, openVpnMemberCredentialSchema])),
  }),
);

export const awgParameterNames = [
  "jc",
  "jmin",
  "jmax",
  "s1",
  "s2",
  "h1",
  "h2",
  "h3",
  "h4",
] as const;
const awgParametersSchema = z.partialRecord(
  z.enum(awgParameterNames),
  z.int().min(0).max(0xffffffff),
);

const endpointFields = { id: vpnEndpointIdSchema, mode: vpnEndpointModeSchema };
const tunnelHealthSchema = z.object({
  interface: z.enum(["ok", "unavailable"]),
  lastAppliedAt: z.iso.datetime().optional(),
});
export const tunnelServerSchema = z.object({
  publicKey: tunnelPublicKeySchema,
  listenPort: z.int().min(1).max(65535),
  awg: awgParametersSchema.optional(),
});

const tunnelInfoSchema = z.object({
  ...endpointFields,
  protocol: tunnelProtocolSchema,
  server: tunnelServerSchema.nullable(),
  health: tunnelHealthSchema,
});
const openVpnInfoSchema = z.object({
  ...endpointFields,
  protocol: z.literal("openvpn"),
  server: z.object({ serverCa: z.string() }).nullable(),
  health: z.object({
    revocationDir: z.enum(["ok", "missing"]),
    management: z.enum(["ok", "unavailable"]),
    lastAppliedAt: z.iso.datetime().optional(),
  }),
});

export const agentInfoSchema = z.object({
  version: z.string().min(1),
  endpoints: z.array(z.discriminatedUnion("protocol", [tunnelInfoSchema, openVpnInfoSchema])),
});

export const agentMutationSchema = z.object({ result: z.enum(["changed", "already"]) });
export const agentErrorSchema = z.object({
  code: z.enum([
    "endpoint_unknown",
    "method_not_allowed",
    "read_only",
    "invalid_request",
    "credential_revoked",
    "credential_in_use",
    "preshared_key_required",
    "endpoint_unavailable",
  ]),
});

export type TunnelCredential = z.output<typeof tunnelCredentialSchema>;
export type TunnelMemberCredential = z.output<typeof tunnelMemberCredentialSchema>;
export type TunnelServer = z.output<typeof tunnelServerSchema>;
export type AgentInfo = z.output<typeof agentInfoSchema>;
export type AgentMembers = z.output<typeof agentMembersSchema>;
export type AgentMutation = z.output<typeof agentMutationSchema>;
export type AgentErrorCode = z.output<typeof agentErrorSchema>["code"];
