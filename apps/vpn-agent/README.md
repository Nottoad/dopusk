# dopusk-vpn-agent

Standalone WireGuard and AmneziaWG gateway agent for dopusk. For gateway installation, certificates, systemd unit, configuration, version verification, and first sync, see [Connecting a VPN gateway](../../docs/ADMIN.md#connecting-a-vpn-gateway) and [ADR-0011](../../docs/adr/0011-vpn-agent-on-gateway.md).

## Reproducible build from a release checkout

Check out the release tag that matches the `dopusk` worker image (`vYYYY.M.MICRO`), install frozen dependencies, and build the standalone binary:

```sh
git checkout v2026.12.4
bun install --frozen-lockfile
bun run vpn-agent:build
```

The build script reads the exact release tag (`vYYYY.M.MICRO`) on `HEAD`, strips the leading `v`, compiles it into `DOPUSK_VERSION` with `--minify --no-compile-autoload-dotenv --no-compile-autoload-bunfig`, and writes `./apps/vpn-agent/dist/dopusk-vpn-agent`.

To cross-compile for a Linux gateway or pass an explicit release version (for example from a source tarball), pass `--version`, `--target`, and `--outfile`. Because `vpn-agent:build` runs inside `apps/vpn-agent`, `--outfile ./dist/...` writes under `./apps/vpn-agent/dist/`:

```sh
bun run vpn-agent:build -- --version 2026.12.4 --target bun-linux-x64 --outfile ./dist/dopusk-vpn-agent-2026.12.4-linux-x64
```

This writes `./apps/vpn-agent/dist/dopusk-vpn-agent-2026.12.4-linux-x64`. You can also pass `DOPUSK_VERSION=2026.12.4 bun run --cwd apps/vpn-agent build`. The script fails closed when neither an explicit CalVer version nor an exact release tag on `HEAD` is present.

## Commands

- `dopusk-vpn-agent serve [--config <file>]` — starts the pinned TLS 1.3 (`X25519MLKEM768`) mTLS server and runs the 60-second peer reconciliation loop.
- `dopusk-vpn-agent restore <interface> [--config <file>]` — restores managed peers from `state.json` without reading TLS files or contacting `dopusk`.
- `dopusk-vpn-agent status [--json] [--config <file>]` — inspects managed and unmanaged peers on configured interfaces without printing PSKs.
- `dopusk-vpn-agent --version` — prints the compiled release version.
