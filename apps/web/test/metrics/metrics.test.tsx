import { createMeResponse } from "@dopusk/contract/testing";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  buildMetricsReportCsv,
  flattenMetricsReport,
} from "../../src/features/metrics/metricsFormat";
import { I18nProvider } from "../../src/lib/i18n";
import { createQueryClient } from "../../src/lib/query";
import { resetMockState, setMockScenario } from "../../src/mocks/controller";
import { createMetricsMockHandlers, MOCK_METRICS_REPORT } from "../../src/mocks/metrics";
import { mockServer } from "../../src/mocks/server";
import { routeTree } from "../../src/routeTree.gen";

const CUSTOM_PERIOD = "period=custom&from=2026-11-01&to=2026-11-30";

beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
  mockServer.resetHandlers();
  resetMockState();
  vi.restoreAllMocks();
});

afterAll(() => {
  mockServer.close();
});

function useAdminMocks() {
  mockServer.use(
    http.get("*/api/me", () =>
      HttpResponse.json(createMeResponse({ role: "admin", adminCount: 2 })),
    ),
    ...createMetricsMockHandlers(),
  );
}

function renderMetricsRoute(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { productName: "dopusk" },
  });
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <I18nProvider initialLocale="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("@dopusk/web metrics report", () => {
  it("renders the before/after table from the mock report", async () => {
    useAdminMocks();
    renderMetricsRoute(`/admin/metrics?${CUSTOM_PERIOD}`);

    expect(await screen.findByText("Period: 01/11/2026–30/11/2026")).toBeTruthy();

    const medianRow = await screen.findByText("3,600,000").then((cell) => cell.closest("tr"));
    expect(medianRow).not.toBeNull();
    if (!medianRow) throw new Error("median row is not rendered");
    expect(within(medianRow).getByText("Median")).toBeTruthy();
    expect(within(medianRow).getByText("ms")).toBeTruthy();
    expect(within(medianRow).getByRole("spinbutton", { name: "Before: Median" })).toBeTruthy();

    expect(screen.getByText("Request to grant")).toBeTruthy();
    expect(screen.getByText("Active access")).toBeTruthy();
    expect(screen.getByText("No expiry")).toBeTruthy();
    expect(screen.getByText("Drift by week")).toBeTruthy();
    expect(screen.getByText("Week of 23/11/2026: extra access")).toBeTruthy();
    expect(screen.getByText("Week of 23/11/2026: missing access")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeTruthy();
  });

  it("shows the empty state instead of the table when the period has no data", async () => {
    setMockScenario("empty");
    useAdminMocks();
    renderMetricsRoute(`/admin/metrics?${CUSTOM_PERIOD}`);

    expect(await screen.findByText("No data for this period")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("builds one metric,before,after line per metric from the report", () => {
    const report = {
      ...MOCK_METRICS_REPORT,
      baseline: { "requestToGrantDuration.medianMs": 3_600_000, customNote: 7 },
    };
    const csv = buildMetricsReportCsv(report);
    const lines = csv.trimEnd().split("\n");

    expect(lines[0]).toBe("metric,before,after");
    expect(lines).toContain("requestToGrantDuration.medianMs,3600000,3600000");
    expect(lines).toContain("activeGrants.withExpiry,,14");
    expect(lines).toContain("driftByWeek.2026-11-23.extra,,2");
    expect(lines).toContain("driftByWeek.2026-11-23.missing,,1");
    expect(lines).toContain("manualStepsPerRequest,,0");
    expect(lines.at(-1)).toBe("customNote,7,");
    expect(lines).toHaveLength(flattenMetricsReport(report).length + 2);
    expect(csv.endsWith("\n")).toBe(true);

    const emptyCsv = buildMetricsReportCsv({
      ...MOCK_METRICS_REPORT,
      requestToGrantDuration: { medianMs: null, p90Ms: null, maxMs: null },
      driftByWeek: [],
    });
    expect(emptyCsv).toContain("requestToGrantDuration.medianMs,,\n");
    expect(emptyCsv).not.toContain("driftByWeek.");
  });

  it("downloads the CSV built from the loaded report with the baseline from the address", async () => {
    useAdminMocks();
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:metrics");
    let downloadName = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadName = this.download;
    });
    renderMetricsRoute(`/admin/metrics?${CUSTOM_PERIOD}&baseline.catalogChangesCount=9`);

    const download = await screen.findByRole("button", { name: "Download CSV" });
    await waitFor(() => expect(download.hasAttribute("disabled")).toBe(false));
    const baselineInput = screen.getByRole("spinbutton", { name: "Before: Changes" });
    expect(baselineInput).toHaveProperty("value", "9");

    fireEvent.click(download);
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));

    const blob = createObjectURL.mock.calls[0]?.[0];
    if (!(blob instanceof Blob)) throw new Error("no CSV blob was created");
    expect(await blob.text()).toContain("catalogChangesCount,9,4\n");
    expect(downloadName).toBe("metrics-report-2026-11-01-2026-11-30.csv");
  });
});
