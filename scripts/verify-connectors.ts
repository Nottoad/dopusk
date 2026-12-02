import { createSanitizer } from "../packages/config/src/index";
import { runKeycloakCheckPerms } from "./verify-connectors/check-perms";
import {
  type Env,
  loadVerifyConfig,
  sensitiveValues,
  type VerifyConfig,
  VerifyRefusedError,
} from "./verify-connectors/config";
import { renderReport } from "./verify-connectors/report";
import { describeTargets, planRows, runVerify, type VerifyDeps } from "./verify-connectors/suite";

const USAGE = "Usage: bun run verify:connectors [--dry-run]";

export interface VerifyOutcome {
  readonly exitCode: number;
  readonly lines: readonly string[];
}

// 0: every check passed; 1: a check failed; 2: refused, nothing was called.
export async function verifyConnectors(
  argv: readonly string[],
  env: Env,
  deps: Partial<VerifyDeps> & { yaml?: string } = {},
): Promise<VerifyOutcome> {
  const sanitize = createSanitizer(sensitiveValues(env));
  const finish = (exitCode: number, lines: readonly string[]): VerifyOutcome => ({
    exitCode,
    lines: lines.map(sanitize),
  });

  if (argv.length > 1 || argv.some((arg) => arg !== "--dry-run")) {
    return finish(2, [USAGE]);
  }

  const { yaml, ...rest } = deps;
  let config: VerifyConfig;
  try {
    config = loadVerifyConfig(env, { yaml });
  } catch (error) {
    if (error instanceof VerifyRefusedError) {
      return finish(2, [`Refused: ${error.message}. No calls were made.`]);
    }
    throw error;
  }

  const runId = Date.now().toString(36);
  const targets = describeTargets(config, runId);
  if (argv.includes("--dry-run")) {
    return finish(
      0,
      renderReport(
        [
          "verify:connectors — dry-run: the plan of calls; nothing is called and nothing is changed.",
          ...targets,
        ],
        planRows(config, runId),
      ),
    );
  }

  const { rows, passed, failed, skipped } = await runVerify(config, runId, {
    fetch: rest.fetch,
    runCheckPerms:
      rest.runCheckPerms ?? ((target) => runKeycloakCheckPerms(target, { fetch: rest.fetch })),
  });
  return finish(failed > 0 ? 1 : 0, [
    ...renderReport(["verify:connectors — run.", ...targets], rows),
    "",
    `Result: ${passed} passed, ${failed} failed, ${skipped} skipped.`,
  ]);
}

if (import.meta.main) {
  try {
    const outcome = await verifyConnectors(Bun.argv.slice(2), process.env);
    for (const line of outcome.lines) console.log(line);
    process.exitCode = outcome.exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(createSanitizer(sensitiveValues(process.env))(message));
    process.exitCode = 1;
  }
}
