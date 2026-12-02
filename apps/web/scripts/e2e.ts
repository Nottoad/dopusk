import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const e2eDir = resolve(import.meta.dir, "../e2e");
const specs = existsSync(e2eDir)
  ? readdirSync(e2eDir).filter((file) => /\.(?:spec|test)\.[cm]?tsx?$/.test(file))
  : [];

if (specs.length === 0) {
  console.log("No e2e scenarios in apps/web/e2e.");
  process.exit(0);
}

const proc = Bun.spawnSync(["bunx", "playwright", "test"], {
  cwd: resolve(import.meta.dir, ".."),
  stdout: "inherit",
  stderr: "inherit",
});
process.exit(proc.exitCode ?? 1);
