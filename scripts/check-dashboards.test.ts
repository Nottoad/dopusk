import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { COPY_GROUPS, findDrift } from "./check-dashboards";

const REPO_ROOT = join(import.meta.dir, "..");

let root: string;

function write(rel: string, content: string): void {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function writeAllInSync(): void {
  for (const { source, copies } of COPY_GROUPS) {
    for (const rel of [source, ...copies]) {
      write(rel, `content of ${source}\n`);
    }
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "check-dashboards-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("check-dashboards", () => {
  it("accepts the repository as committed", () => {
    expect(findDrift(REPO_ROOT)).toEqual([]);
  });

  it("accepts identical copies", () => {
    writeAllInSync();
    expect(findDrift(root)).toEqual([]);
  });

  it("flags a copy of the dashboard that differs by one byte", () => {
    writeAllInSync();
    write("deploy/chart/files/dopusk.json", "content of deploy/dashboards/dopusk.json\n ");
    expect(findDrift(root)).toEqual([
      "deploy/chart/files/dopusk.json: differs from deploy/dashboards/dopusk.json",
    ]);
  });

  it("flags a rules copy in the compose tree that differs", () => {
    writeAllInSync();
    write("deploy/compose/full/prometheus/dopusk.rules.yaml", "other\n");
    expect(findDrift(root)).toEqual([
      "deploy/compose/full/prometheus/dopusk.rules.yaml: differs from deploy/rules/dopusk.rules.yaml",
    ]);
  });

  it("flags a missing copy and a missing source", () => {
    writeAllInSync();
    rmSync(join(root, "deploy/chart/files/dopusk.rules.yaml"));
    rmSync(join(root, "deploy/dashboards/dopusk.json"));
    expect(findDrift(root)).toEqual([
      "deploy/dashboards/dopusk.json: source file is missing",
      "deploy/chart/files/dopusk.rules.yaml: copy is missing (source deploy/rules/dopusk.rules.yaml)",
    ]);
  });
});
