# ADR-0009: VPN Module — Gateway Agent and Worker Connector

- **Status:** Accepted (owner decisions, 2026-12-03)
- **Date:** 2026-12-03
- **Tracking issue:** #17

## Context

Self-hosted installations need `dopusk` to manage the full VPN access lifecycle across WireGuard, AmneziaWG, and OpenVPN gateways alongside IdP and Git systems: requests and approvals, onboarding delivery, device inventory, expiry, revocation, offboarding, and drift reconciliation.

Four constraints shape the design:

1. **Out of the data and sign-in path ([`docs/ARCHITECTURE.md`](../ARCHITECTURE.md)).** VPN tunnels must keep forwarding traffic and accepting valid peers or certificates when `dopusk` (`api`, `worker`, PostgreSQL) or the gateway agent is down, and gateways must recover their peer set after a host reboot without network access to `dopusk`.
2. **Secret isolation and zero secrets in PostgreSQL.** Only `worker` holds connector secrets (mTLS client key, OpenVPN CA key, `tls-crypt` key). `api` never calls external systems and never receives connector secrets. PostgreSQL stores only public device attributes (public keys, tunnel addresses, certificate serials, certificates, expiry timestamps, and issuer fingerprints).
3. **`dopusk` behind VPN during onboarding.** When the web panel is reachable only over VPN, a newly onboarded person cannot sign in to download a profile before connecting to VPN. Profile delivery must work before first sign-in.
4. **Seamless adoption of existing gateways ([`docs/ADOPTION.md`](../ADOPTION.md)).** Existing installations run gateways provisioned by infrastructure-as-code (IaC) with active peers and OpenVPN certificates. Adoption must preserve existing user profiles without reissuance while establishing a clean ownership boundary: IaC owns gateway infrastructure (interfaces, server private keys, listening ports, AmneziaWG obfuscation parameters, `server.conf`, firewall, and NAT); `dopusk` owns only who is permitted.

Access recertification (#19) is deferred to Later and stays outside this module.

## Decision

### 1. Single Native VPN Module and `gateway × protocol` Catalog Model

Implement one native VPN module covering WireGuard, AmneziaWG, and OpenVPN:

- **Worker connector (`@dopusk/connector-vpn`, tier 4):** implements `Connector` against the gateway agent over mTLS, with a network-free `/schema` subpath imported by `core` and `api` for config validation, key format validation, and client profile rendering.
- **Gateway agent (`apps/vpn-agent`, binary `dopusk-vpn-agent`):** runs on the gateway host with two protocol drivers — `tunnel` (WireGuard via `wg`, AmneziaWG via `awg`) and `openvpn` (revocation directory and management unix socket).
- **Catalog model (`gateway × protocol`):** each gateway host is one `target_system` of `type: vpn`. Each configured endpoint (`wg`, `awg`, `ovpn`) is a separate catalog entitlement with its own approval class, owners, duration policy, and reconciliation mode. One grant maps to one endpoint, preserving the standard grant model without cross-endpoint fan-out.
- **Snapshot-sourced server parameters:** server public keys, listening ports, AmneziaWG server-side obfuscation parameters, and the OpenVPN server CA certificate are reported by the agent via `GET /v1/info` and stored in snapshot `external_object.attrs` rather than duplicated in `config.yaml`.
- **Exception to [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) §5 ("no schema changes for a new connector"):** VPN extends the database schema with a `vpn_device` table (per-grant public keys, tunnel addresses, certificate metadata, delivery timestamp, `origin` in `browser | own_key | emailed | imported`, and `revoked_at`) and an `issue_vpn_profile` outbox task operation (`grant_id` required) so key generation, gateway application, and email delivery execute in one worker job without persisting private keys.

### 2. Gateway Agent: Standalone Compiled Binary and Hardened systemd Unit

Deliver `dopusk-vpn-agent` as a standalone Linux executable (`dopusk-vpn-agent-<version>-linux-x64` and `-linux-arm64`) built from the same commit and version as the container image, published with `SHA256SUMS` and build provenance attestation:

- **Exception to [`docs/STACK.md`](../STACK.md) §1 ("no `bun build --compile`"):** `bun build --compile` is permitted exclusively for `dopusk-vpn-agent`. Core `dopusk` processes (`api`, `worker`, `migrate`, `admin`, `keycloak-setup`) remain in the single container image running on the Bun runtime.
- **Build hardening:** compile with `--compile --minify --no-compile-autoload-dotenv --no-compile-autoload-bunfig` so the binary never auto-loads `.env` or `bunfig.toml` from its working directory.
- **Host footprint and systemd sandbox:** the host holds the binary (`/usr/local/bin/dopusk-vpn-agent`), one systemd unit, a secret-free JSON config (`/etc/dopusk-vpn-agent/config.json`), the agent's own TLS key pair (`0600`), a public PEM bundle of trusted worker client certificates (`worker-clients.pem`), and atomic public state (`/var/lib/dopusk-vpn-agent/state.json`). The unit runs as uid 0 inside a restricted sandbox (`WorkingDirectory=/var/lib/dopusk-vpn-agent`, `CapabilityBoundingSet=CAP_NET_ADMIN`, `NoNewPrivileges=yes`, `ProtectSystem=strict`, `ReadWritePaths=/var/lib/dopusk-vpn-agent <revocationDir>`, `ProtectHome=yes`, `PrivateTmp=yes`, `RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK`) so it can invoke the host's `wg`/`awg` binaries (matching the host kernel modules) and connect to the root-owned OpenVPN management unix socket.
- **No `dopusk` secrets on the gateway:** the agent holds no `dopusk` database credentials, no OpenVPN CA key, and never reads WireGuard, AmneziaWG, or OpenVPN server private keys.
- **Subcommands:** `serve` (mTLS HTTP API), `restore <interface>` (invoked by `wg-quick`/`awg-quick` `PostUp` to restore peers from `state.json`), `import` (read-only peer and OpenVPN `index.txt` adoption), and `status` (local inspection and rollback export).

### 3. Worker ↔ Agent Channel: Unidirectional mTLS with Pinned Certificates

- **Direction and network boundary:** `worker` initiates HTTPS connections to the agent's TCP port on an internal gateway address. Host firewall / security group rules allow that port only from cluster node subnets, paired with `worker` `NetworkPolicy` egress to the gateway `/32`. The agent never opens connections back to `dopusk`.
- **Mutual pinning without a shared CA:** both sides pin self-signed certificates. The agent verifies `worker` against `trustedClientsFile` (public PEM bundle); `worker` verifies the agent against its pinned certificate in `connection` while keeping only the worker mTLS client private key in `worker` environment (`secrets.agentClientKeyEnv`).
- **Rotation guard:** either side rotates without downtime by loading a two-certificate bundle. Because Bun's TLS verification drops one entry when two certificates in a bundle share the same subject, worker client certificates carry a date in `CN` (for example, `dopusk-worker-2026-12`), and the agent refuses to start if `trustedClientsFile` contains duplicate subjects. Certificate expiry is tracked through `secretExpiresAt`.
- **Convergent API:** `GET /v1/info`, `GET /v1/endpoints/:id/members`, `PUT /v1/endpoints/:id/members/:account`, and `DELETE /v1/endpoints/:id/members/:account` return idempotent `changed | already` outcomes. API `/v1` evolves additively; `worker` version N interoperates with agent N and N−1, while wider skew triggers a `check` warning.

### 4. Data-Plane Independence and Monotonic Revocation

- **VPN operates without `dopusk`:** active WireGuard and AmneziaWG peers stay in the kernel, and OpenVPN revocations persist as files in the revocation directory. On host reboot or interface restart, `PostUp = /usr/local/bin/dopusk-vpn-agent restore %i` restores peers from `state.json` before `dopusk-vpn-agent.service` starts and without reaching `dopusk`. Pending grants and revocations retry in the outbox (up to 10 retries, 30s to 10m backoff).
- **Safe tunnel updates:** the `tunnel` driver invokes `wg` or `awg` via `Bun.spawn` with explicit argument arrays (never a shell) and applies deltas exclusively via `set <if> peer … allowed-ips <addr>/32 … peer … remove`. It never calls `setconf`, `syncconf`, `addconf`, or `private-key` (which would risk erasing the server private key or listening port) and never reads `dump` (whose first line exposes the server private key).
- **Self-healing and monotonicity:** a 60-second loop restores managed peers cleared by an accidental interface reload and removes any revoked key that reappears. Revocation is monotonic across all protocols: `PUT` carrying a previously revoked public key or OpenVPN serial returns `409 credential_revoked` (`permanent` error in `worker`). Unmanaged peers (`account: null`) are reported as `extra` drift for reconciliation rather than silently removed.
- **Staged `readOnly` mode:** each endpoint can run in `readOnly` mode during adoption, rejecting mutations while serving `info` and `members`.

### 5. Profile Delivery by Email with QR Code and No Automatic Profile Revocation

- **Email to the person card address:** when a VPN grant becomes `active` with no active devices (including during onboarding while `person.status = pending`), `worker` enqueues `issue_vpn_profile` in the same transaction. The task generates a key pair in memory (X25519 for WireGuard/AmneziaWG; ECDSA P-256 + signed certificate for OpenVPN), inserts the public `vpn_device` row, applies the credential to the agent first, then sends the `.conf` or `.ovpn` profile directly over SMTP to `person.email`, and records `delivered_at` plus an audit event (device, endpoint, key fingerprint, recipient email domain).
- **Zero private keys in storage or logs:** the generated private key lives only in `issue_vpn_profile` task memory (redacted via `secretValues`) and never enters PostgreSQL (`vpn_device`, `outbox_task`, `notification`, or `audit_event`). An SMTP failure triggers a retry that generates a new key and revokes the undelivered device. When `env: production`, SMTP without TLS or STARTTLS fails as `permanent smtp_insecure`.
- **QR codes via `qr` 0.7.2:** WireGuard and AmneziaWG emails include an inline PNG QR code attached via `cid:` (never an external image URL) rendered with `node:zlib` from `qr` **0.7.2** (MIT OR Apache-2.0, zero dependencies, npm provenance attestation, with `qr/decode.js` used in round-trip tests; pinned in [`docs/STACK.md`](../STACK.md)). OpenVPN profiles (3–4 KiB) exceed QR capacity and are sent as `.ovpn` attachments without QR. Holders already connected to VPN can still generate WireGuard/AmneziaWG keys locally in the browser (**My access**, inline SVG QR) so the private key never leaves their device.
- **Onboarding coordination:** VPN account identity is derived locally from `person.login` (`accountDirectory: "derived"`), so VPN issuance does not wait for Keycloak account creation. Once the VPN profile is delivered, if the person has not signed in yet (no `auth_user`), `dopusk` re-sends the Keycloak password-setup email so the link is fresh once VPN is up.
- **No automatic revocation of unused profiles:** there is no activation-window timer or automatic profile expiry. A profile stays active until the device is deleted, the grant expires or is revoked (`manual`, `given_up`, `expired`), or the person is offboarded. "Send new profile" creates an additional device (subject to `maxDevicesPerPerson`) without revoking existing devices.

### 6. WireGuard and AmneziaWG Adoption: Full Import, Single Writer Thereafter

1. Deploy `dopusk-vpn-agent` with all endpoints in `readOnly` mode; configure the `vpn` system in `dopusk` and verify `check`.
2. Run `dopusk-vpn-agent import --endpoint <id> --peers <csv>` on the host using a neutral `account,publicKey` CSV; the agent reads each peer's `allowed-ips` directly from the live interface without touching the kernel.
3. Run catalog member import in `dopusk` to import all existing peers as `origin: import` grants and `origin: 'imported'` devices (linking any unmatched logins via `linkExternalAccount`). Address allocation skips imported addresses.
4. Verify zero drift in `observe` mode.
5. Switch ownership in a single IaC rollout: stop generating `[Peer]` blocks and stop invoking `syncconf` on `wg0`/`awg0`, add `PostUp = /usr/local/bin/dopusk-vpn-agent restore %i` to `[Interface]`, and switch the agent endpoints out of `readOnly`. From that point forward, `dopusk` is the sole writer of peers while IaC keeps owning `[Interface]` and routing.

### 7. OpenVPN PKI, Revocation, and One-Restart Migration

- **Imported CA or dopusk-generated CA:** `worker` signs ECDSA P-256 client certificates (`CN=<login>.<deviceId>`, unique random positive 128-bit serial, `EKU=clientAuth`, issuer DN copied byte-for-byte from the CA certificate) using `node:crypto` (accepting RSA or EC CA keys in PKCS#1, PKCS#8, or SEC1 format, with optional passphrase) and minimal in-house DER encoding (no external X.509 npm dependency).
  - If `secrets.openvpnCaKeyEnv` (plus optional `secrets.openvpnCaKeyPassphraseEnv`) and `connection.endpoints.<id>.caCertificate` supply an existing CA, `dopusk` uses it.
  - Otherwise, the operator generates a dedicated ECDSA P-256 CA once via `dopusk vpn-ca init --cn "<name>" --key-out <path>` (writes the key with mode `0600`, never prints it to stdout, prints the CA certificate to stdout) and injects the key into `worker` environment.
  - `secrets.openvpnTlsCryptKeyEnv` passes the shared `tls-crypt` key to `worker` directly, removing any need for agent-side secret sealing.
- **No profile reissuance:** keeping the existing CA, server certificate, and `tls-crypt` key preserves all active client profiles. Automated bulk reissuance and automatic certificate renewal are deferred; operators or holders issue a new profile manually when needed.
- **Revocation directory and management socket (one planned restart):** `dopusk-vpn-agent import --endpoint ovpn --index index.txt --revoked <serials>` adopts valid (`V`) certificates into `state.json` and writes revoked (`R` and existing CRL) serials as files in `revocationDir`, followed by catalog member import in `dopusk`. During one planned maintenance window, IaC switches `server.conf` from `crl.pem` to `crl-verify <revocationDir> dir`, enables `management <unix-socket> unix`, and restarts OpenVPN once (clients reconnect automatically with unchanged profiles). After that restart, revocation writes `<revocationDir>/<decimal-serial>` and runs `kill <CN>` on the management socket without restarting OpenVPN again — avoiding both the OpenVPN 2.6.x–2.7.1 multi-CRL hot-reload bug and `nextUpdate` CRL expiration outages.

## Rejected Alternatives

### 1. SSH-Based Management from `worker` (No Agent)

Connecting from `worker` to the VPN host over SSH with `sudo` to invoke `wg`/`awg` and write OpenVPN revocation files was rejected:

- Granting `worker` `sudo` rights to write configs or run privileged commands (`sudo tee` is equivalent to full root, and argument-pattern `sudoers` rules are brittle) turns any `worker` compromise into full root access on an internet-facing router and full traffic interception.
- Surviving host reboots still requires a local peer state file and a `PostUp` restore script on the gateway — an ad-hoc shell agent without typed schemas, health checks, or monotonic revocation.
- Adds an SSH client outside [`docs/STACK.md`](../STACK.md) and couples `worker` directly to host CLI output parsing.

### 2. Docker on the Gateway (Agent Container or VPN Servers in a `dopusk` Container)

Running `dopusk vpn-agent` as a subcommand of the main `dopusk` container image on the gateway — or hosting the VPN servers inside a `dopusk`-managed container — was rejected:

- Requires installing and maintaining Docker Engine (`dockerd`/`containerd`) on a dedicated VPN router host and pulling the full ~500 MiB `dopusk` image (`api`, `web`, `worker`) per gateway.
- On a routing host, `dockerd` sets the `FORWARD` chain policy to `DROP` when enabling IP forwarding unless configured with `ip-forward-no-drop`, creating a second firewall writer alongside IaC.
- Shipping `amneziawg-tools` (`awg`) inside a container risks userland/kernel module version drift, whereas the host binary invokes the host's own `wg`/`awg` utilities.
- `PostUp` peer restoration on reboot would depend on `dockerd` startup instead of running directly when `wg-quick`/`awg-quick` brings up the interface.
- Running OpenVPN or WireGuard servers inside a `dopusk` container would place `dopusk` directly in the data path (breaking [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) during upgrades or outages) and require handing server private keys to `dopusk`.

### 3. External VPN Control Planes and Panels

Integrating with third-party VPN panels or control planes (such as Headscale, NetBird, Tailscale, wg-easy, Pritunl, or cloud-managed client VPNs) or wrapping external PKI scripts (`easy-rsa`) was rejected:

- Forces installations running standard WireGuard, AmneziaWG, and OpenVPN gateways to deploy and operate a separate control plane and migrate every user (and SaaS offerings conflict with self-hosted operation).
- Does not cover AmneziaWG alongside WireGuard and OpenVPN in one unified model.
- External control planes own key issuance and policy state differently: Headscale manages ACLs as a single policy document rather than a group API, and IdP-group-authorized VPNs defer revocation until the next OIDC/SAML sign-in instead of dropping sessions promptly on offboarding.
- Wrapping host `easy-rsa` scripts leaves two writers competing over `index.txt` and CRL files.

## Consequences

### Positive

- One connector, one device model, and one host agent serve WireGuard, AmneziaWG, and OpenVPN.
- VPN traffic continues uninterrupted across `dopusk` outages, agent restarts, and gateway reboots.
- Gateway hosts need no container runtime, hold no `dopusk` secrets, and keep using their native `wg`/`awg` packages.
- Existing WireGuard, AmneziaWG, and OpenVPN users transition without profile reissuance, and OpenVPN stops restarting on every revocation after the single migration restart.
- Private keys never touch PostgreSQL, `api`, `notification`, or `audit_event`.

### Costs and Explicit Exceptions

- **Second release artifact and `STACK.md` exception:** CI and release workflows build and attest `dopusk-vpn-agent-<version>-linux-{x64,arm64}` with `bun build --compile` (exception documented in [`docs/STACK.md`](../STACK.md) §1). Linux builds link against glibc; musl or baseline-CPU targets require additional build targets if needed later.
- **New dependency:** `qr` **0.7.2** is added to [`docs/STACK.md`](../STACK.md) (and root workspace catalog when implemented).
- **Schema and outbox extension:** [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) §5 gains an explicit exception for `vpn_device` and `issue_vpn_profile` when the connector lands.
- **One-time IaC work:** operators open the agent TCP port from cluster node subnets, configure `worker` `NetworkPolicy` egress, add `PostUp restore %i` and hand WG/AWG peer management to `dopusk`, and run one planned OpenVPN restart for `crl-verify … dir` and unix `management`.

### Residual Risks and Mitigations

1. **Private key in the recipient's mailbox:** a compromised mailbox grants network-level VPN access until revoked (the same mailbox also receives IdP password-reset links). Mitigations: private keys stay in `worker` task memory only, production enforces SMTP TLS/STARTTLS, QR images use `cid:` attachments rather than external URLs, client configs disallow scripts (`clientOptions` allowlist), second-factor authentication in Keycloak remains the application barrier, and admins or holders can revoke a device or grant immediately.
2. **Imported OpenVPN CA shared with the server certificate:** when an installation imports an existing CA that also signed the OpenVPN server certificate, a compromised `worker` could sign a rogue server certificate (code signs only `clientAuth`, but direct key theft bypasses code). Mitigations: `worker` secret isolation and audit logging; installations requiring strict separation can generate a client-only CA with `dopusk vpn-ca init`.
3. **Agent privileges on the gateway:** `dopusk-vpn-agent` runs as uid 0 inside a systemd sandbox with `CAP_NET_ADMIN` and write access to its state directory and OpenVPN revocation directory. A compromised agent could modify WG/AWG peers or revoke OpenVPN serials, though it cannot read server private keys or the OpenVPN CA key; reconciliation surfaces unmanaged peers as `extra` drift within one snapshot interval.
4. **Missing OpenVPN revocation directory:** deleting `revocationDir` silently disables revocations. Mitigation: the agent's 60-second check reports `revocationDir: missing` in `GET /v1/info`, surfaced as a `check` warning in the panel.
5. **Duplicate subjects in the mTLS client bundle:** break dual-certificate rotation in Bun TLS. Mitigation: worker client certificates include a date in `CN`, and the agent rejects duplicate subjects at startup.
