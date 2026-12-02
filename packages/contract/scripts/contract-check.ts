import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { generateOpenApiDocument, getContractRoutes } from "../src/app";
import { ROUTES } from "../src/index";
import { parseApiMarkdownRoutes } from "../testing/api-doc";

function formatKey(method: string, path: string): string {
  return `${method.toUpperCase()} ${path}`;
}

export function checkContractConsistency(rootDir: string): string[] {
  const errors: string[] = [];
  const apiMdPath = resolve(rootDir, "docs/API.md");
  const apiMd = readFileSync(apiMdPath, "utf8");
  const docRoutes = parseApiMarkdownRoutes(apiMd);

  const docSet = new Set(docRoutes.map((r) => formatKey(r.method, r.path)));
  const contractEntries = Object.values(ROUTES);
  const contractSet = new Set(contractEntries.map((r) => formatKey(r.method, r.path)));

  for (const key of docSet) {
    if (!contractSet.has(key)) {
      errors.push(`Route present in docs/API.md but missing from ROUTES: ${key}`);
    }
  }
  for (const key of contractSet) {
    if (!docSet.has(key)) {
      errors.push(`Route present in ROUTES but missing from docs/API.md: ${key}`);
    }
  }

  const appRouteSet = new Set(
    getContractRoutes().map((r) => {
      const m = r.method === "ALL" ? "*" : r.method.toUpperCase();
      return formatKey(m, r.path);
    }),
  );

  for (const r of contractEntries) {
    if (r.path === "/healthz" || r.path === "/readyz") continue;
    const key = formatKey(r.method, r.path);
    if (!appRouteSet.has(key)) {
      errors.push(`Route in ROUTES not registered in createApp(): ${key}`);
    }
  }

  for (const key of appRouteSet) {
    if (!contractSet.has(key)) {
      errors.push(`Route registered in createApp() missing from ROUTES: ${key}`);
    }
  }

  return errors;
}

export function checkOpenApiSnapshot(
  snapshotPath: string,
  options?: { update?: boolean },
): string[] {
  const generatedDoc = generateOpenApiDocument();
  if (options?.update) {
    writeFileSync(snapshotPath, `${JSON.stringify(generatedDoc, null, 2)}\n`, "utf8");
    return [];
  }

  if (!existsSync(snapshotPath)) {
    return [`Missing OpenAPI snapshot at ${snapshotPath}; run openapi:update`];
  }

  const currentRaw = readFileSync(snapshotPath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(currentRaw);
  } catch {
    return [`Invalid JSON in OpenAPI snapshot ${snapshotPath}; run openapi:update`];
  }

  if (JSON.stringify(parsed) !== JSON.stringify(generatedDoc)) {
    return [
      `OpenAPI snapshot ${snapshotPath} is out of date with packages/contract schemas; run openapi:update`,
    ];
  }

  return [];
}

if (import.meta.main) {
  const update = process.argv.includes("--update");
  const pkgDir = resolve(import.meta.dir, "..");
  const rootDir = resolve(pkgDir, "../..");
  const snapshotPath = resolve(pkgDir, "openapi.json");

  const errors = [
    ...checkContractConsistency(rootDir),
    ...checkOpenApiSnapshot(snapshotPath, { update }),
  ];

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(err);
    }
    process.exit(1);
  }

  console.info(
    update
      ? "Contract check passed and openapi.json updated."
      : `Contract check passed (${Object.keys(ROUTES).length} routes, OpenAPI snapshot in sync).`,
  );
}
