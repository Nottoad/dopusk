import { expect, test } from "bun:test";
import { createVpnConnectorSchema, vpnConnectionSchema } from "../src/schema";

const certificate = "-----BEGIN CERTIFICATE-----\nZml4dHVyZQ==\n-----END CERTIFICATE-----";
const connection = {
  agentUrl: "https://gateway.example.com",
  agentServerCertificates: certificate,
  agentClientCertificate: certificate,
  endpoints: { wg: { protocol: "wireguard" } },
};

test("requires OpenVPN secrets only for connections with an OpenVPN endpoint", () => {
  expect(createVpnConnectorSchema(connection).secretKeys).toEqual(["agentClientKeyEnv"]);
  const schema = createVpnConnectorSchema({
    ...connection,
    endpoints: {
      ...connection.endpoints,
      ovpn: { protocol: "openvpn", caCertificate: certificate },
    },
  });
  expect(schema.secretKeys).toEqual([
    "agentClientKeyEnv",
    "openvpnCaKeyEnv",
    "openvpnTlsCryptKeyEnv",
  ]);
  expect(schema.optionalSecretKeys).toEqual(["openvpnCaKeyPassphraseEnv"]);
});

test.each([
  "http://gateway.example.com",
  "https://gateway.example.com/api",
  "https://gateway.example.com/?arg=1",
])("refuses a non-HTTPS-origin agent URL: %s", (agentUrl) => {
  expect(vpnConnectionSchema.safeParse({ ...connection, agentUrl }).success).toBe(false);
});
