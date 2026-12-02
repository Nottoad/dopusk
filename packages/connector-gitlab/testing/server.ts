import { createGitLabStub } from "./stub";

function parseArgs(argv: readonly string[]): { hostname: string; port: number; token: string } {
  let hostname = "0.0.0.0";
  let port = 8089;
  let token = "glpat-stub-token";

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--hostname" && next) {
      hostname = next;
      i += 1;
    } else if (arg === "--port" && next) {
      const parsed = Number.parseInt(next, 10);
      if (Number.isInteger(parsed) && parsed > 0) {
        port = parsed;
      }
      i += 1;
    } else if (arg === "--token" && next) {
      token = next;
      i += 1;
    }
  }

  return { hostname, port, token };
}

if (import.meta.main) {
  const opts = parseArgs(Bun.argv.slice(2));
  const stub = createGitLabStub({
    hostname: opts.hostname,
    port: opts.port,
    token: opts.token,
  });
  console.log(`GitLab stub listening on ${stub.url}`);
}
