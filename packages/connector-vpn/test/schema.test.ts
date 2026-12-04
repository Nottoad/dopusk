import { expect, test } from "bun:test";
import { createVpnConnectorSchema, vpnConnectionSchema } from "../src/schema";

const certificate = "-----BEGIN CERTIFICATE-----\nZml4dHVyZQ==\n-----END CERTIFICATE-----";
const connection = {
  agentUrl: "https://gateway.example.com",
  agentServerCertificates: certificate,
  agentClientCertificate: certificate,
  endpoints: { wg: { protocol: "wireguard" } },
};

function certificateWithBody(body: string): string {
  return `-----BEGIN CERTIFICATE-----${body}-----END CERTIFICATE-----`;
}

test.each([
  ["one certificate", certificate, certificate],
  ["adjacent certificates", certificate.repeat(2), certificate.repeat(2)],
  [
    "outer and inter-certificate whitespace",
    `\u00a0 ${certificate}\r\n\t${certificate} \r\n`,
    `${certificate}\r\n\t${certificate}`,
  ],
  ["body whitespace and CRLF", certificateWithBody("\r\n Zml4\t\r\ndHVyZQ== \r\n"), true],
  ["whitespace-only body", certificateWithBody(" \t"), true],
  ["empty bundle", " \r\n", false],
  ["missing initial body whitespace", certificateWithBody("Zml4dHVyZQ==\n"), false],
  ["only one body character", certificateWithBody("\n"), false],
  ["invalid body character", certificateWithBody("\nZml4:dHVyZQ==\n"), false],
  ["missing end marker", "-----BEGIN CERTIFICATE-----\nZml4dHVyZQ==\n", false],
  ["text between certificates", `${certificate}\ntext\n${certificate}`, false],
  ["trailing text", `${certificate}\ntext`, false],
] as const)("validates agent certificate bundles with %s", (_label, bundle, expected) => {
  const parsed = vpnConnectionSchema.safeParse({ ...connection, agentServerCertificates: bundle });
  if (typeof expected === "string") {
    expect(parsed.data?.agentServerCertificates).toBe(expected);
  } else {
    expect(parsed.success).toBe(expected);
  }
});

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
