import { createRequestDetail, createRequestItemDetail } from "@dopusk/contract/testing";
import { createTranslator } from "@dopusk/i18n";
import { afterEach, expect, it, vi } from "vitest";
import { buildItemStages } from "../../src/features/requests/itemStages";

afterEach(() => {
  vi.unstubAllEnvs();
});

it.each([
  { zone: "Asia/Makassar", until: "2026-12-27T23:59:59Z", date: "27/12/2026" },
  { zone: "America/Los_Angeles", until: "2026-12-28T00:01:00Z", date: "28/12/2026" },
])("shows the UTC day for a request term in $zone", ({ zone, until, date }) => {
  vi.stubEnv("TZ", zone);
  const t = createTranslator("en");
  const item = createRequestItemDetail({
    status: "provisioned",
    requestedUntil: until,
    timeline: [{ stage: "provisioned", at: "2026-12-01T10:00:00Z" }],
  });

  const result = buildItemStages(item, createRequestDetail(), "en", t, "myAccess");

  expect(result.stages.find(({ id }) => id === "active")?.detail).toContain(date);
});
