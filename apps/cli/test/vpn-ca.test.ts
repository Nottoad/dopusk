import { expect, test } from "bun:test";
import { createPrivateKey, generateKeyPairSync, X509Certificate } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createOpenVpnCaSigner } from "@dopusk/connector-vpn";

test.each([
  ["p384 default", [], "secp384r1", 3650],
  ["p256 with custom lifetime", ["--curve", "p256", "--days", "20"], "prime256v1", 20],
] as const)(
  "vpn-ca init (%s) prints only the CA certificate",
  async (_label, flags, curve, days) => {
    const directory = await mkdtemp(join(tmpdir(), "dopusk-vpn-ca-test-"));
    const keyPath = join(directory, "ca.key");
    const run = () =>
      Bun.spawnSync(
        [
          process.execPath,
          resolve(import.meta.dir, "../src/main.ts"),
          "vpn-ca",
          "init",
          "--cn",
          "Fixture VPN CA",
          "--key-out",
          keyPath,
          ...flags,
        ],
        { cwd: directory, env: {}, stdout: "pipe", stderr: "pipe" },
      );
    try {
      const result = run();
      expect(result.exitCode).toBe(0);
      expect(result.stderr.length).toBe(0);
      const stdout = result.stdout.toString();
      const ca = new X509Certificate(stdout);
      expect(stdout === ca.toString()).toBe(true);
      expect(ca.subject).toBe("CN=Fixture VPN CA");
      expect(ca.ca).toBe(true);
      expect(ca.checkIssued(ca)).toBe(true);
      expect(ca.verify(ca.publicKey)).toBe(true);
      expect(ca.validToDate.getTime() - ca.validFromDate.getTime()).toBe(days * 86_400_000);

      const original = await readFile(keyPath);
      const key = createPrivateKey(original);
      expect(ca.checkPrivateKey(key)).toBe(true);
      expect(key.asymmetricKeyDetails?.namedCurve).toBe(curve);
      expect((await stat(keyPath)).mode & 0o777).toBe(0o600);

      const signer = createOpenVpnCaSigner(original.toString(), undefined, stdout);
      const { publicKey } = generateKeyPairSync("ec", { namedCurve: "secp384r1" });
      const client = signer.signClient({
        commonName: "fixture.42",
        publicKey: publicKey.export({ format: "der", type: "spki" }),
        now: ca.validFromDate,
      });
      const certificate = new X509Certificate(client.certificate);
      expect(certificate.verify(ca.publicKey)).toBe(true);
      expect(certificate.checkIssued(ca)).toBe(true);
      expect(client.notAfter.getTime() - ca.validFromDate.getTime()).toBe(
        Math.min(days, 365) * 86_400_000,
      );

      const retry = run();
      expect(retry.exitCode).toBe(1);
      expect(retry.stdout.length).toBe(0);
      expect(retry.stderr.toString() === "OpenVPN CA key file already exists\n").toBe(true);
      expect((await readFile(keyPath)).equals(original)).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);
