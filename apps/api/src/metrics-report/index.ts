import type { ContractHandlers } from "@dopusk/contract";
import {
  type Actor,
  type Clock,
  formatMetricsReportCsv,
  getMetricsReport,
  parseBaselineSearchParams,
  requireAdmin,
} from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { SECURITY_HEADERS } from "../http/security";

export interface MetricsReportHandlersDeps {
  db: DopuskDatabase;
  clock: Clock;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
}

export function createMetricsReportHandlers(
  deps: MetricsReportHandlersDeps,
): Pick<ContractHandlers, "metrics.report"> {
  return {
    "metrics.report": async ({ request, query }) => {
      const actor = await deps.resolveRequestActor(request);
      requireAdmin(actor);
      const baseline = parseBaselineSearchParams(
        new URL(request.url, "http://localhost").searchParams,
      );
      const report = await getMetricsReport(
        deps.db,
        actor,
        { ...query, ...(baseline ? { baseline } : {}) },
        { clock: deps.clock },
      );
      if (query.format === "csv") {
        return new Response(formatMetricsReportCsv(report), {
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="metrics-report.csv"',
            ...SECURITY_HEADERS,
          },
        });
      }
      return report;
    },
  };
}
