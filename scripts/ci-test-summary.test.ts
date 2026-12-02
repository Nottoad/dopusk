import { describe, expect, test } from "bun:test";
import { countByPackage } from "./ci-test-summary";

describe("countByPackage", () => {
  test("counts the tests of each file under its own package, not the package before it", () => {
    const log = [
      "bun test v1.4.4 (38afee6c8)",
      "",
      "packages/i18n/test/check.test.ts:",
      "(pass) i18n catalog > has every key [0.40ms]",
      "",
      "apps/cli/test/keycloak-setup.test.ts:",
      "(pass) keycloak:setup refusals > an unknown flag prints the usage [0.10ms]",
      "(fail) keycloak:setup refusals > a misspelled key is refused [0.20ms]",
      "",
      "scripts/keycloak-setup/keycloak-setup.test.ts:",
      "(pass) keycloak:setup on a realm without the permissions > --dry-run prints the plan [120.00ms]",
    ].join("\n");

    expect(countByPackage(log)).toEqual(
      new Map([
        ["packages/i18n", { pass: 1, fail: 0 }],
        ["apps/cli", { pass: 1, fail: 1 }],
        ["scripts", { pass: 1, fail: 0 }],
      ]),
    );
  });
});
