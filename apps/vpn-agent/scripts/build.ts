import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const RELEASE_VERSION_RE = /^v?(\d{4}\.(?:1[0-2]|[1-9])\.[1-9]\d{0,2})$/;
const RELEASE_TAG_RE = /^v(\d{4}\.(?:1[0-2]|[1-9])\.[1-9]\d{0,2})$/;

const agentDir = resolve(import.meta.dir, "..");
const defaultEntrypoint = join(agentDir, "src", "main.ts");
const defaultOutfile = join(agentDir, "dist", "dopusk-vpn-agent");

export function normalizeReleaseVersion(raw: string): string | null {
  const match = RELEASE_VERSION_RE.exec(raw.trim());
  return match?.[1] ?? null;
}

export function resolveReleaseVersion(explicitVersion: string | undefined, gitCwd: string): string {
  if (explicitVersion !== undefined && explicitVersion.trim() !== "") {
    const normalized = normalizeReleaseVersion(explicitVersion);
    if (!normalized) {
      throw new Error(
        `Invalid release version "${explicitVersion}". Expected CalVer YYYY.M.MICRO (for example 2026.12.4).`,
      );
    }
    return normalized;
  }

  const tags = Bun.spawnSync(["git", "tag", "--points-at", "HEAD"], {
    cwd: gitCwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (tags.exitCode !== 0) {
    throw new Error(
      "Unable to determine release version from git HEAD. Check out a release tag (vYYYY.M.MICRO) or pass --version <YYYY.M.MICRO> (or DOPUSK_VERSION=<YYYY.M.MICRO>).",
    );
  }

  const releaseVersions = [
    ...new Set(
      tags.stdout
        .toString("utf8")
        .split(/\r?\n/)
        .map((line) => RELEASE_TAG_RE.exec(line.trim())?.[1])
        .filter((value): value is string => value !== undefined),
    ),
  ];

  if (releaseVersions.length === 1 && releaseVersions[0]) {
    return releaseVersions[0];
  }
  if (releaseVersions.length > 1) {
    throw new Error(
      `Multiple release tags point to HEAD (${releaseVersions.join(", ")}). Pass --version <YYYY.M.MICRO> or DOPUSK_VERSION=<YYYY.M.MICRO>.`,
    );
  }
  throw new Error(
    "No release tag (vYYYY.M.MICRO) points to HEAD. Check out a release tag or pass --version <YYYY.M.MICRO> (or DOPUSK_VERSION=<YYYY.M.MICRO>).",
  );
}

export function createBuildArgs(options: {
  version: string;
  entrypoint: string;
  outfile: string;
  target?: string;
}): string[] {
  const args = [
    "build",
    "--compile",
    "--minify",
    "--no-compile-autoload-dotenv",
    "--no-compile-autoload-bunfig",
    "--define",
    `DOPUSK_VERSION=${JSON.stringify(options.version)}`,
  ];
  if (options.target) {
    args.push("--target", options.target);
  }
  args.push(options.entrypoint, "--outfile", options.outfile);
  return args;
}

export function buildAgent(
  argv: string[],
  cwd: string = process.cwd(),
): { version: string; outfile: string } {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      version: { type: "string" },
      outfile: { type: "string" },
      target: { type: "string" },
    },
  });
  if (positionals.length > 0) {
    throw new Error(
      "Usage: build.ts [--version <YYYY.M.MICRO>] [--target <bun-target>] [--outfile <path>]",
    );
  }

  const version = resolveReleaseVersion(values.version, cwd);
  const outfile = values.outfile ? resolve(cwd, values.outfile) : defaultOutfile;
  const args = createBuildArgs({
    version,
    entrypoint: defaultEntrypoint,
    outfile,
    target: values.target,
  });

  const result = Bun.spawnSync([process.execPath, ...args], {
    cwd: agentDir,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (result.exitCode !== 0) {
    throw new Error(`bun build failed with exit code ${result.exitCode}`);
  }
  return { version, outfile };
}

if (import.meta.main) {
  try {
    const { version, outfile } = buildAgent(Bun.argv.slice(2));
    console.log(`Built dopusk-vpn-agent ${version} -> ${outfile}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
