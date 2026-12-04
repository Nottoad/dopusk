# dopusk-vpn-agent

Standalone WireGuard and AmneziaWG gateway agent for dopusk. See [ADR-0011](../../docs/adr/0011-vpn-agent-on-gateway.md) and [Connecting a VPN gateway](../../docs/ADMIN.md#connecting-a-vpn-gateway).

## Reproducible build from a release checkout

Check out the release tag that matches the `dopusk` worker image (`vYYYY.M.MICRO`), install frozen dependencies, and compile the standalone binary:

```sh
git checkout v2026.12.4
bun install --frozen-lockfile
bun run vpn-agent:build
```

The build script reads the exact release tag (`vYYYY.M.MICRO`) on `HEAD`, strips the leading `v`, and compiles it into `DOPUSK_VERSION` with `--minify --no-compile-autoload-dotenv --no-compile-autoload-bunfig`. The binary is written to `./apps/vpn-agent/dist/dopusk-vpn-agent`.

To cross-compile for a Linux gateway or pass an explicit release version (for example from a source tarball), pass `--version`, `--target`, and `--outfile`. Because `vpn-agent:build` runs inside `apps/vpn-agent`, a relative `--outfile` such as `./dist/...` writes under `./apps/vpn-agent/dist/`:

```sh
bun run vpn-agent:build -- --version 2026.12.4 --target bun-linux-x64 --outfile ./dist/dopusk-vpn-agent-2026.12.4-linux-x64
```

You can also pass `DOPUSK_VERSION=2026.12.4 bun run --cwd apps/vpn-agent build`. The script fails closed when neither an explicit CalVer version nor an exact release tag on `HEAD` is present.

Verify the compiled version on the target architecture (or after copying the cross-compiled binary to the gateway):

```sh
./apps/vpn-agent/dist/dopusk-vpn-agent --version
```

When installing on the gateway host:

- Built directly on the gateway: `install -m 0755 ./apps/vpn-agent/dist/dopusk-vpn-agent /usr/local/bin/dopusk-vpn-agent`.
- Cross-compiled on another host: copy `./apps/vpn-agent/dist/dopusk-vpn-agent-2026.12.4-linux-x64` to the gateway (for example to `/tmp/dopusk-vpn-agent`), then run `install -m 0755 /tmp/dopusk-vpn-agent /usr/local/bin/dopusk-vpn-agent && rm -f /tmp/dopusk-vpn-agent`.

## Gateway configuration

Place the secret-free configuration at `/etc/dopusk-vpn-agent/config.json`:

```json
{
  "listen": "198.51.100.10:7443",
  "tls": {
    "certFile": "/etc/dopusk-vpn-agent/agent.crt",
    "keyFile": "/etc/dopusk-vpn-agent/agent.key"
  },
  "trustedClientsFile": "/etc/dopusk-vpn-agent/worker-clients.pem",
  "stateFile": "/var/lib/dopusk-vpn-agent/state.json",
  "endpoints": [
    { "id": "wg", "protocol": "wireguard", "interface": "wg0", "mode": "readOnly" },
    { "id": "awg", "protocol": "amneziawg", "interface": "awg0", "mode": "readOnly" }
  ]
}
```

Recommended modes and runtime checks:

- Install `tls.keyFile` owned by `root` with mode `0600`. On startup, the agent verifies that `tls.keyFile` is owned by the service user and has no group or other permissions (`mode & 0o077 === 0`).
- Create the parent directory of `stateFile` (`/var/lib/dopusk-vpn-agent`) owned by `root` with mode `0700`. When accessing state, the agent verifies that the directory is owned by the service user and is not writable by group or others (`mode & 0o022 === 0`), and that `state.json` and its lock file have no group or other permissions.
- `trustedClientsFile` contains one or more self-signed leaf certificates (`CA:FALSE`) with distinct subjects.

Switch an endpoint's `mode` from `readOnly` to `enforce`, then restart the service (`systemctl restart dopusk-vpn-agent`) when ready to let `dopusk` manage peers on that interface.

## Commands

- `dopusk-vpn-agent serve [--config <file>]` — starts the pinned TLS 1.3 (`X25519MLKEM768`) mTLS server and runs the 60-second peer reconciliation loop.
- `dopusk-vpn-agent restore <interface> [--config <file>]` — restores managed peers from `state.json` without reading TLS files or contacting `dopusk`. Wire it as `PostUp = /usr/local/bin/dopusk-vpn-agent restore %i` in `wg-quick` / `awg-quick`.
- `dopusk-vpn-agent status [--json] [--config <file>]` — inspects managed and unmanaged peers on configured interfaces without printing PSKs.
- `dopusk-vpn-agent --version` — prints the compiled release version.
