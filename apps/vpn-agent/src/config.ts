import {
  tunnelProtocolSchema,
  vpnEndpointIdSchema,
  vpnEndpointModeSchema,
} from "@dopusk/connector-vpn/schema";
import { z } from "zod";

export const interfaceNameSchema = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$/)
  .refine((value) => value !== "all" && value !== "interfaces");

export const endpointSchema = z.strictObject({
  id: vpnEndpointIdSchema,
  protocol: tunnelProtocolSchema,
  interface: interfaceNameSchema,
  mode: vpnEndpointModeSchema,
});
export type TunnelEndpoint = z.output<typeof endpointSchema>;

const filePath = z.string().regex(/^\//);

const listenSchema = z
  .string()
  .regex(/^(?:[a-zA-Z0-9.-]+|\[[0-9a-fA-F:]+\]):[0-9]+$/)
  .transform((value, ctx) => {
    const colon = value.lastIndexOf(":");
    const hostname = value.slice(0, colon).replace(/^\[|\]$/g, "");
    const port = Number(value.slice(colon + 1));
    if (port < 1 || port > 65535) {
      ctx.addIssue({ code: "custom", message: "Invalid listen port" });
      return z.NEVER;
    }
    return { hostname, port };
  });

export const configSchema = z
  .strictObject({
    listen: listenSchema,
    tls: z.strictObject({ certFile: filePath, keyFile: filePath }),
    trustedClientsFile: filePath,
    stateFile: filePath,
    endpoints: z.array(endpointSchema).min(1),
  })
  .refine(
    ({ endpoints }) =>
      new Set(endpoints.map((endpoint) => endpoint.id)).size === endpoints.length &&
      new Set(endpoints.map((endpoint) => endpoint.interface)).size === endpoints.length,
    "Endpoint IDs and interfaces must be unique",
  );

export type AgentConfig = z.output<typeof configSchema>;
