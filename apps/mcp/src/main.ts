import { once } from "node:events";
import { type AppConfig, createClock, getConfigSecretValues, loadConfig } from "@dopusk/config";
import { AGENT_SCOPES, AppError, createAgentAuthenticator, digestAgentToken } from "@dopusk/core";
import { checkSchemaVersion, createApiBoss, createKysely, createServicePool } from "@dopusk/db";
import { configureLogging, getAppLogger } from "@dopusk/observability";
import { z } from "zod";
import { createMcpHttpHandler, runMcpStdio } from "./index";
import { MAX_MESSAGE_BYTES } from "./protocol";
import { createPgAgentTokenLookup, registerAgentToken, revokeAgentToken } from "./token-storage";

const registerSchema = z.object({
  personId: z.coerce.number().int().positive(),
  scopes: z.array(z.enum(AGENT_SCOPES)).min(1),
  ttlDays: z.coerce.number().int().min(1).max(90),
});

function requireToken(token: string | undefined): string {
  if (!token) {
    throw new AppError("validation", "Set DOPUSK_MCP_TOKEN in the process environment");
  }
  return token;
}

async function serveHttp(
  fetch: (request: Request) => Promise<Response>,
  hostname: string,
  port: number,
): Promise<void> {
  const server = Bun.serve({ fetch, hostname, port, maxRequestBodySize: MAX_MESSAGE_BYTES });
  const logger = getAppLogger("mcp");
  const signal = new AbortController();
  const onSignal = () => signal.abort();
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  logger.info("MCP HTTP server listening", { hostname, port: server.port });
  try {
    if (!signal.signal.aborted) {
      await once(signal.signal, "abort");
    }
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await server.stop();
  }
}

function originsFromEnv(value: string | undefined): string[] {
  return value === undefined
    ? []
    : value.split(",").map((entry) => {
        const origin = entry.trim();
        const parsed = URL.parse(origin);
        if (!parsed || !["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin) {
          throw new AppError("validation", "Expected exact origins in DOPUSK_MCP_ALLOWED_ORIGINS");
        }
        return origin;
      });
}

async function run(
  config: AppConfig,
  env: NodeJS.ProcessEnv,
  argv: readonly string[],
): Promise<void> {
  const [command = "stdio", ...args] = argv;
  const dbUrl = config.secrets.dbUrl;
  if (!dbUrl) {
    throw new AppError("validation", "Database URL is required");
  }

  const clock = createClock(config);
  const logger = getAppLogger("mcp");
  const db = createKysely(
    createServicePool({
      connectionString: dbUrl,
      max: config.db.maxConnections,
      connectionTimeoutMillis: 5000,
      onIdleError: () => logger.error("MCP database connection failed"),
    }),
  );
  try {
    if (!(await checkSchemaVersion(db)).ok) {
      throw new AppError("validation", "Apply the dopusk migrations before starting MCP");
    }
    if (command === "register-token" && args.length >= 1 && args.length <= 3) {
      const input = registerSchema.safeParse({
        personId: args[0],
        scopes: [...new Set((args[1] ?? "mcp:read").split(","))],
        ttlDays: args[2] ?? "30",
      });
      if (!input.success) {
        throw new AppError(
          "validation",
          "Expected a person ID, valid scopes, and a lifetime of 1 to 90 days",
        );
      }
      const digest = await digestAgentToken(requireToken(env.DOPUSK_MCP_TOKEN));
      if (!digest) {
        throw new AppError("validation", "DOPUSK_MCP_TOKEN has an invalid format");
      }
      const result = await registerAgentToken(db, clock, { ...input.data, digest });
      console.log(JSON.stringify({ id: result.id, expiresAt: result.expires_at.toISOString() }));
      return;
    }
    if (command === "revoke-token" && args.length === 1) {
      const id = z.uuid().safeParse(args[0]);
      if (!id.success) {
        throw new AppError("validation", "Expected a token ID");
      }
      await revokeAgentToken(db, clock, id.data);
      return;
    }
    if ((command !== "http" && command !== "stdio") || args.length !== 0) {
      throw new AppError("validation", "Expected http, stdio, register-token, or revoke-token");
    }

    const authenticate = createAgentAuthenticator(createPgAgentTokenLookup(db), clock);
    const boss = createApiBoss(dbUrl);
    boss.on("error", () => logger.error("MCP queue connection failed"));
    try {
      await boss.start({ attempts: 3 });
      const options = { db, config, clock, boss, authenticate };
      if (command === "stdio") {
        const token = requireToken(env.DOPUSK_MCP_TOKEN);
        await runMcpStdio({
          ...options,
          token,
          input: process.stdin,
          writeLine: async (line) => {
            if (!process.stdout.write(line)) {
              await once(process.stdout, "drain");
            }
          },
        });
      } else {
        const port = z.coerce
          .number()
          .int()
          .min(0)
          .max(65535)
          .safeParse(env.DOPUSK_MCP_PORT ?? "3001");
        if (!port.success) {
          throw new AppError("validation", "DOPUSK_MCP_PORT must be a valid port");
        }
        const fetch = createMcpHttpHandler({
          ...options,
          allowedOrigins: originsFromEnv(env.DOPUSK_MCP_ALLOWED_ORIGINS),
        });
        await serveHttp(fetch, env.DOPUSK_MCP_HOST ?? "127.0.0.1", port.data);
      }
    } finally {
      await boss.stop();
    }
  } finally {
    await db.destroy();
  }
}

async function main(): Promise<void> {
  try {
    const env = process.env;
    const config = loadConfig(env, { profile: "migrate" });
    const dispose = await configureLogging({
      component: "mcp",
      secretValues: getConfigSecretValues(config),
      writeLine: (line) => process.stderr.write(line),
    });
    try {
      await run(config, env, Bun.argv.slice(2));
    } finally {
      await dispose();
    }
  } catch (error) {
    console.error(error instanceof AppError ? error.message : "MCP process failed");
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  await main();
}
