import { relative } from "node:path";

const serialTestFiles = new Set([
  "apps/api/test/audit.test.ts",
  "apps/api/test/auth.test.ts",
  "apps/api/test/roles.test.ts",
  "apps/cli/test/keycloak-account-protection.test.ts",
  "packages/connector-keycloak/test/keycloak-connector.test.ts",
  "scripts/keycloak-setup/fixture.test.ts",
  "scripts/keycloak-setup/keycloak-setup.test.ts",
]);
const bunTestFile = /[._](?:test|spec)\.(?:[jt]sx?|[cm][jt]s)$/;
const keycloakFixture = /\b(?:startKeycloakFixture|KEYCLOAK_IMAGE)\b|quay\.io\/keycloak\//;
const lockWaitSeconds = 300;

async function checkGroups(paths: string[]): Promise<void> {
  if (paths.length === 0) throw new Error("Pass the backend test directories to check");

  const git = Bun.spawnSync(["git", "ls-files", "-z", "--", ...paths], { stderr: "inherit" });
  if (git.exitCode !== 0) throw new Error("Could not list backend test files");

  const testFiles = new Set(
    git.stdout
      .toString()
      .split("\0")
      .filter((file) => bunTestFile.test(file)),
  );
  const errors: string[] = [];
  for (const file of serialTestFiles) {
    if (!testFiles.has(file)) errors.push(`${file}: serial test is outside the backend test list`);
  }
  for (const file of testFiles) {
    const usesKeycloak = keycloakFixture.test(await Bun.file(file).text());
    if (usesKeycloak && !serialTestFiles.has(file)) {
      errors.push(`${file}: uses a Keycloak fixture and must be marked serial`);
    } else if (!usesKeycloak && serialTestFiles.has(file)) {
      errors.push(`${file}: marked serial without a Keycloak fixture`);
    }
  }
  if (errors.length > 0) throw new Error(errors.join("\n"));

  console.log(
    `Backend test groups: ${serialTestFiles.size} serial Keycloak, ${testFiles.size - serialTestFiles.size} parallel`,
  );
}

async function acquireKeycloakLock(file: string): Promise<() => Promise<void>> {
  const lockPath = process.env.KEYCLOAK_TEST_LOCK;
  if (!lockPath) throw new Error("KEYCLOAK_TEST_LOCK is required for serial Keycloak tests");

  const waitStartedAt = performance.now();
  // The child holds the lock until the worker closes its stdin, including when a worker exits.
  const lock = Bun.spawn(
    [
      "flock",
      "--no-fork",
      "--timeout",
      String(lockWaitSeconds),
      lockPath,
      "sh",
      "-c",
      "printf '\\n' && exec cat >/dev/null",
    ],
    { stdin: "pipe", stdout: "pipe", stderr: "inherit" },
  );
  const ready = lock.stdout.getReader();
  const { done } = await ready.read();
  ready.releaseLock();
  if (done) {
    lock.stdin.end();
    throw new Error(
      `${file}: could not acquire the Keycloak test lock within ${lockWaitSeconds}s (flock exited ${await lock.exited})`,
    );
  }

  const acquiredAt = performance.now();
  console.log(`Keycloak lock acquired: ${file} wait=${Math.round(acquiredAt - waitStartedAt)}ms`);
  return async () => {
    lock.stdin.end();
    const exitCode = await lock.exited;
    if (exitCode !== 0) throw new Error(`${file}: Keycloak lock holder exited ${exitCode}`);
    console.log(
      `Keycloak lock released: ${file} held=${Math.round(performance.now() - acquiredAt)}ms`,
    );
  };
}

if (import.meta.main) {
  await checkGroups(process.argv.slice(2));
} else {
  const file = relative(process.cwd(), Bun.main);
  if (serialTestFiles.has(file)) {
    const { beforeAll, afterAll } = await import("bun:test");
    let release: (() => Promise<void>) | undefined;
    beforeAll(
      async () => {
        release = await acquireKeycloakLock(file);
      },
      (lockWaitSeconds + 5) * 1000,
    );
    afterAll(async () => release?.());
  }
}
