import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { demoErrors } from "../scripts/check.ts";

const ENTRY = "demo/assets/index-a1b2.js";
const WORKER = "demo/mockServiceWorker.js";

let dist: string;

function write(path: string, content = ""): void {
  mkdirSync(dirname(join(dist, path)), { recursive: true });
  writeFileSync(join(dist, path), content);
}

/** The shape of a Vite demo build: the page, its entry, styles and icon, and the mock worker. */
function buildDemo(entrySrc = `/${ENTRY}`): void {
  write(
    "demo/index.html",
    `<!doctype html><html><head><link rel="icon" href="/demo/favicon.ico" /><script type="module" crossorigin src="${entrySrc}"></script><link rel="stylesheet" crossorigin href="/demo/assets/index-c3d4.css"></head><body><div id="root"></div></body></html>`,
  );
  write("demo/favicon.ico");
  write(ENTRY, "export {};");
  write("demo/assets/index-c3d4.css");
  write(WORKER, "self.addEventListener('fetch', () => {});");
}

function replaceWithDirectory(path: string): void {
  rmSync(join(dist, path));
  mkdirSync(join(dist, path));
}

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "dopusk-site-demo-"));
});

afterEach(() => {
  rmSync(dist, { recursive: true, force: true });
});

describe("site:check on the demo build", () => {
  it("accepts a demo whose entry, styles, icon and mock worker are files under /demo/", async () => {
    buildDemo();
    expect(await demoErrors(dist)).toEqual([]);
  });

  it("rejects an entry that resolves to the demo page instead of a script", async () => {
    buildDemo("/demo/");
    expect(await demoErrors(dist)).toEqual([
      "dist/demo/index.html: /demo/ is the entry but not a .js file",
    ]);
  });

  it("rejects a directory in place of the entry", async () => {
    buildDemo();
    replaceWithDirectory(ENTRY);
    expect(await demoErrors(dist)).toEqual([
      `dist/demo/index.html: /${ENTRY} is not a built file under dist/${ENTRY}`,
    ]);
  });

  it("rejects a directory in place of the mock worker", async () => {
    buildDemo();
    replaceWithDirectory(WORKER);
    expect(await demoErrors(dist)).toEqual([
      `dist/${WORKER} is not a built file: the demo has no mock worker`,
    ]);
  });

  it("rejects a missing entry", async () => {
    buildDemo();
    rmSync(join(dist, ENTRY));
    expect(await demoErrors(dist)).toEqual([
      `dist/demo/index.html: /${ENTRY} is not a built file under dist/${ENTRY}`,
    ]);
  });

  it("rejects a missing mock worker", async () => {
    buildDemo();
    rmSync(join(dist, WORKER));
    expect(await demoErrors(dist)).toEqual([
      `dist/${WORKER} is not a built file: the demo has no mock worker`,
    ]);
  });
});
