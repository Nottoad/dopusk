import { type Clock, countExpiredUnrevokedGrants, type OutboxMetricsRecorder } from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { getAppLogger, type ObservabilityRuntime } from "@dopusk/observability";

export interface ExpiredGrantsMonitorDeps {
  db: DopuskDatabase;
  clock: Clock;
  observability?: ObservabilityRuntime;
}

export interface ExpiredGrantsMonitor {
  readonly count: () => number;
  readonly refresh: () => Promise<number>;
  readonly wrapOutboxMetrics: (base?: OutboxMetricsRecorder) => OutboxMetricsRecorder;
}

export function createExpiredGrantsMonitor(deps: ExpiredGrantsMonitorDeps): ExpiredGrantsMonitor {
  let cachedCount = 0;
  const logger = deps.observability?.logger ?? getAppLogger("worker");

  if (deps.observability) {
    deps.observability.metrics.setExpiredGrantsUnrevokedReader(() => cachedCount);
  }

  const refresh = async (): Promise<number> => {
    try {
      cachedCount = await countExpiredUnrevokedGrants(deps.db, deps.clock);
    } catch {
      logger.warn("Failed to refresh the expired unrevoked grants metric");
    }
    return cachedCount;
  };

  const wrapOutboxMetrics = (base?: OutboxMetricsRecorder): OutboxMetricsRecorder => ({
    onAttempt: base?.onAttempt,
    onOutcome: (operation, outcome) => {
      base?.onOutcome?.(operation, outcome);
      if (operation === "sync_grant" && (outcome === "done" || outcome === "failed")) {
        void refresh();
      }
    },
  });

  return {
    count: () => cachedCount,
    refresh,
    wrapOutboxMetrics,
  };
}
