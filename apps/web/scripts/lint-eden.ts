import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function collectSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    if (entry === "node_modules" || entry === "dist" || entry === "coverage") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx") &&
      entry !== "routeTree.gen.ts"
    ) {
      files.push(full);
    }
  }
  return files;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
}

function scanImportSpecifiers(source: string): string[] {
  const code = stripComments(source);
  const specifiers: string[] = [];
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\bfrom\s+)?["']([^"']+)["']/g,
    /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    for (const match of code.matchAll(re)) {
      if (match[1]) {
        specifiers.push(match[1]);
      }
    }
  }
  return [...new Set(specifiers)];
}

export function checkEdenImportsSource(source: string, relPath: string): string[] {
  const errors: string[] = [];
  const normalizedPath = relPath.replaceAll("\\", "/");
  const isApiModule = normalizedPath === "apps/web/src/lib/api.ts";
  const isServiceModule = normalizedPath.startsWith("apps/web/src/services/");

  for (const spec of scanImportSpecifiers(source)) {
    if (spec === "@elysiajs/eden" || spec.startsWith("@elysiajs/eden/")) {
      if (!isApiModule) {
        errors.push(
          `${normalizedPath}: direct import of "${spec}" is forbidden outside apps/web/src/lib/api.ts; use queryOptions/mutations from services/`,
        );
      }
      continue;
    }

    if (spec.startsWith(".")) {
      const resolved = resolve(dirname(normalizedPath), spec).replaceAll("\\", "/");
      if (
        resolved.endsWith("/apps/web/src/lib/api") ||
        resolved.endsWith("/apps/web/src/lib/api.ts")
      ) {
        if (!isServiceModule && !isApiModule) {
          errors.push(
            `${normalizedPath}: importing lib/api ("${spec}") is forbidden outside apps/web/src/services/; components must use queryOptions factories from services/`,
          );
        }
      }
    }
  }

  return errors;
}

export function runEdenLint(
  rootDir: string = resolve(dirname(fileURLToPath(import.meta.url)), "../../.."),
): string[] {
  const webSrcDir = join(rootDir, "apps", "web", "src");
  const errors: string[] = [];

  for (const file of collectSourceFiles(webSrcDir)) {
    const rel = relative(rootDir, file).replaceAll("\\", "/");
    const content = readFileSync(file, "utf8");
    errors.push(...checkEdenImportsSource(content, rel));
  }

  return errors;
}

if (import.meta.main) {
  const errors = runEdenLint();
  if (errors.length > 0) {
    for (const err of errors) {
      console.error(err);
    }
    process.exit(1);
  }
}
