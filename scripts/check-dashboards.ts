import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface CopyGroup {
  source: string;
  copies: string[];
}

export const COPY_GROUPS: CopyGroup[] = [
  {
    source: "deploy/dashboards/dopusk.json",
    copies: [
      "deploy/chart/files/dopusk.json",
      "deploy/compose/full/grafana/dashboards/dopusk.json",
    ],
  },
  {
    source: "deploy/rules/dopusk.rules.yaml",
    copies: [
      "deploy/chart/files/dopusk.rules.yaml",
      "deploy/compose/full/prometheus/dopusk.rules.yaml",
    ],
  },
];

// Copies must be byte-identical to the source: Helm and Compose ship them as they are.
export function findDrift(root: string, groups: CopyGroup[] = COPY_GROUPS): string[] {
  const problems: string[] = [];
  for (const { source, copies } of groups) {
    const sourcePath = join(root, source);
    if (!existsSync(sourcePath)) {
      problems.push(`${source}: source file is missing`);
      continue;
    }
    const expected = readFileSync(sourcePath);
    for (const copy of copies) {
      const copyPath = join(root, copy);
      if (!existsSync(copyPath)) {
        problems.push(`${copy}: copy is missing (source ${source})`);
      } else if (!expected.equals(readFileSync(copyPath))) {
        problems.push(`${copy}: differs from ${source}`);
      }
    }
  }
  return problems;
}

if (import.meta.main) {
  const problems = findDrift(process.cwd());
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("Dashboard and rules copies match their sources.");
}
