import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./screens",
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [["list"]],
  outputDir: join(tmpdir(), "dopusk-playwright-screens"),
  use: {
    baseURL: "http://localhost:3000",
    locale: "en-US",
    colorScheme: "light",
    trace: "off",
  },
  projects: [
    {
      name: "screens",
      testMatch: "**/*.screens.ts",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        locale: "en-US",
        colorScheme: "light",
      },
    },
    {
      name: "readme",
      testMatch: "**/*.collage.ts",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 780 },
        deviceScaleFactor: 2,
        locale: "en-US",
        colorScheme: "light",
      },
    },
    {
      name: "site",
      testMatch: "**/*.capture.ts",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        locale: "en-US",
        colorScheme: "light",
      },
    },
  ],
});
