// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import screensConfig from "../playwright.screens.config";

const CAPTURE_PATH = resolve(import.meta.dirname, "../screens/capture.screens.ts");

describe("documentation screenshot capture configuration", () => {
  it("uses English browser locale in Playwright screens config", () => {
    expect(screensConfig.use?.locale).toBe("en-US");
    const screensProject = screensConfig.projects?.find((project) => project.name === "screens");
    expect(screensProject?.use?.locale).toBe("en-US");
  });

  it("captures stand screenshots in English without Russian UI assertions or inputs", () => {
    const source = readFileSync(CAPTURE_PATH, "utf8");
    expect(source).toMatch(/locale:\s*"en"/);
    expect(source).not.toMatch(/locale:\s*"ru"/);
    expect(source).not.toMatch(/[\u0400-\u04FF]/);
  });
});
