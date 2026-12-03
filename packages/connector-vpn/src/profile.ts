import type { z } from "zod";
import { awgParameterNames, type TunnelServer, type tunnelProtocolSchema } from "./schema";

export interface TunnelProfileInput {
  protocol: z.output<typeof tunnelProtocolSchema>;
  privateKey: string;
  presharedKey: string;
  address: string;
  server: TunnelServer;
  publicAddress: string;
  routes: readonly string[];
  dns?: readonly string[];
  keepalive?: number;
}

export function renderTunnelProfile(input: TunnelProfileInput): string {
  const {
    address,
    dns,
    keepalive,
    privateKey,
    protocol,
    presharedKey,
    publicAddress,
    routes,
    server,
  } = input;
  const lines = ["[Interface]", `PrivateKey = ${privateKey}`, `Address = ${address}/32`];
  if (dns?.length) lines.push(`DNS = ${dns.join(", ")}`);
  if (protocol === "amneziawg") {
    for (const name of awgParameterNames) {
      const value = server.awg?.[name];
      if (value !== undefined) {
        lines.push(`${name.charAt(0).toUpperCase()}${name.slice(1)} = ${value}`);
      }
    }
  }

  lines.push(
    "",
    "[Peer]",
    `PublicKey = ${server.publicKey}`,
    `PresharedKey = ${presharedKey}`,
    `AllowedIPs = ${routes.join(", ")}`,
    `Endpoint = ${publicAddress}`,
  );
  if (keepalive !== undefined) lines.push(`PersistentKeepalive = ${keepalive}`);
  return `${lines.join("\n")}\n`;
}
