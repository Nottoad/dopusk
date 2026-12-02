import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkText, loadForbiddenWords } from "./neutral-check";

const SCRIPT_PATH = resolve(import.meta.dir, "neutral-check.ts");
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "neutral-check-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

// Assembled at run time: a literal here would be a finding of the check itself.
const FOREIGN = "ACME";
const foreignEnv = (kind: string) => [FOREIGN, kind, "ID"].join("_");
const foreignLabel = [FOREIGN.toLowerCase(), "dispatch"].join(".");
const ownEnv = (kind: string) => ["DOPUSK", kind, "ID"].join("_");
const ownLabel = ["dopusk", "dispatch"].join(".");

describe("neutral check: prefixes of dispatch variables and labels", () => {
  it("flags a variable with a prefix other than the project's", () => {
    const name = foreignEnv("DISPATCH");
    expect(checkText("x.ts", `const id = process.env.${name};`)).toEqual([
      `x.ts:1: foreign prefix in environment variable (${name})`,
    ]);
  });

  it("flags a task variable and a label of another prefix", () => {
    expect(checkText("x.ts", `process.env.${foreignEnv("TASK")}`)).toHaveLength(1);
    expect(checkText("x.ts", `labels["${foreignLabel}"] = id;`)).toEqual([
      `x.ts:1: foreign prefix in label (${foreignLabel})`,
    ]);
  });

  it("accepts the project's own names", () => {
    const text = `process.env.${ownEnv("DISPATCH")}; process.env.${ownEnv("TASK")}; labels["${ownLabel}"]`;
    expect(checkText("x.ts", text)).toEqual([]);
  });
});

describe("neutral check: optional DOPUSK_NEUTRAL_WORDS_FILE", () => {
  it("returns an empty word set when the path is unset or blank", () => {
    expect(loadForbiddenWords(undefined).size).toBe(0);
    expect(loadForbiddenWords("   ").size).toBe(0);
  });

  it("matches words from the file case-insensitively without printing the word", () => {
    const dir = makeTempDir();
    const wordsFile = join(dir, "words.txt");
    writeFileSync(wordsFile, "\n  ContosoWord  \n\n");

    const words = loadForbiddenWords(wordsFile);
    const findings = checkText("x.ts", "const tenant = 'contosoword';", words);
    expect(findings).toEqual(["x.ts:1: forbidden word"]);
    expect(findings[0]).not.toContain("contosoword");
  });

  it("fails the CLI check when DOPUSK_NEUTRAL_WORDS_FILE matches and passes when unset", () => {
    const dir = makeTempDir();
    const repoDir = join(dir, "repo");
    const wordsFile = join(dir, "words.txt");
    writeFileSync(wordsFile, "ContosoWord\n");

    const init = Bun.spawnSync(["git", "init", repoDir], { stdout: "pipe", stderr: "pipe" });
    expect(init.exitCode).toBe(0);
    writeFileSync(join(repoDir, "sample.txt"), "hello contosoword\n");
    const add = Bun.spawnSync(["git", "add", "sample.txt"], {
      cwd: repoDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(add.exitCode).toBe(0);

    const { DOPUSK_NEUTRAL_WORDS_FILE: _ignored, ...baseEnv } = process.env;

    const withFile = Bun.spawnSync(["bun", "run", SCRIPT_PATH], {
      cwd: repoDir,
      env: { ...baseEnv, DOPUSK_NEUTRAL_WORDS_FILE: wordsFile },
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(withFile.exitCode).toBe(1);
    const stderr = withFile.stderr.toString("utf8");
    expect(stderr.trim()).toBe("sample.txt:1: forbidden word");
    expect(stderr.toLowerCase()).not.toContain("contosoword");

    const withoutFile = Bun.spawnSync(["bun", "run", SCRIPT_PATH], {
      cwd: repoDir,
      env: baseEnv,
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(withoutFile.exitCode).toBe(0);
    expect(withoutFile.stderr.toString("utf8")).toBe("");
  });
});
