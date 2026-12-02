import { PRODUCT_NAME } from "@dopusk/config";
import {
  type Counter,
  type Histogram,
  type Meter,
  metrics,
  type ObservableGauge,
} from "@opentelemetry/api";
import { PrometheusExporter, PrometheusSerializer } from "@opentelemetry/exporter-prometheus";

export interface PoolStatsSnapshot {
  total: number;
  idle: number;
  waiting: number;
}

export interface PrometheusMetricsOptions {
  prefix?: string;
  host?: string;
  port?: number;
  enableServer?: boolean;
}

export interface PrometheusMetricsHandle {
  readonly exporter: PrometheusExporter;
  readonly port: number | undefined;
  collectText: () => Promise<string>;
  stop: () => Promise<void>;
}

export interface RegisterTechnicalMetricsOptions {
  includeWorkerGauges?: boolean;
}

export interface TechnicalMetrics {
  readonly meter: Meter;
  readonly httpRequestsTotal: Counter;
  readonly httpRequestDurationSeconds: Histogram;
  readonly dbQueryDurationSeconds: Histogram;
  readonly dbPoolConnections: ObservableGauge;
  readonly outboxOldestPendingAgeSeconds?: ObservableGauge;
  readonly expiredGrantsUnrevoked?: ObservableGauge;
  recordHttpRequest: (method: string, status: number, durationSeconds: number) => void;
  recordDbQuery: (operation: string, status: "ok" | "error", durationSeconds: number) => void;
  setPoolStatsReader: (reader: (() => PoolStatsSnapshot) | null) => void;
  setOutboxOldestPendingAgeReader: (reader: (() => number) | null) => void;
  setExpiredGrantsUnrevokedReader: (reader: (() => number) | null) => void;
}

const DEFAULT_METRICS_HOST = "0.0.0.0";
const DEFAULT_METRICS_PORT = 9464;
const PROMETHEUS_CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8";
const DURATION_BUCKET_BOUNDARIES_SECONDS = [
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
];

export function normalizeMetricPrefix(prefix: string = PRODUCT_NAME): string {
  return prefix.replace(/_+$/, "");
}

export function getMeter(name: string = PRODUCT_NAME): Meter {
  return metrics.getMeter(name);
}

export function createPrometheusMetrics(
  options: PrometheusMetricsOptions = {},
): PrometheusMetricsHandle {
  const prefix = normalizeMetricPrefix(options.prefix ?? PRODUCT_NAME);
  const exporter = new PrometheusExporter({
    preventServerStart: true,
    prefix,
    withoutScopeInfo: true,
  });
  const serializer = new PrometheusSerializer(prefix, false, undefined, false, true);

  const collectText = async (): Promise<string> => {
    const { resourceMetrics } = await exporter.collect();
    return serializer.serialize(resourceMetrics);
  };

  let server: ReturnType<typeof Bun.serve> | undefined;
  if (options.enableServer !== false) {
    const hostname = options.host ?? DEFAULT_METRICS_HOST;
    const port = options.port ?? DEFAULT_METRICS_PORT;
    server = Bun.serve({
      hostname,
      port,
      fetch: async (request) => {
        const pathname = new URL(request.url, "http://localhost").pathname;
        if (pathname !== "/metrics") {
          return new Response("Not Found", { status: 404 });
        }
        if (request.method !== "GET" && request.method !== "HEAD") {
          return new Response("Method Not Allowed", { status: 405 });
        }
        const body = await collectText();
        return new Response(request.method === "HEAD" ? null : body, {
          status: 200,
          headers: {
            "content-type": PROMETHEUS_CONTENT_TYPE,
          },
        });
      },
    });
  }

  return {
    exporter,
    get port() {
      return server?.port;
    },
    collectText,
    stop: async () => {
      if (server) {
        const active = server;
        server = undefined;
        await active.stop(true);
      }
      await exporter.shutdown();
    },
  };
}

export function registerTechnicalMetrics(
  meter: Meter = getMeter(),
  options: RegisterTechnicalMetricsOptions = {},
): TechnicalMetrics {
  const httpRequestsTotal = meter.createCounter("http_requests", {
    description: "Total number of HTTP requests by method and status code",
  });

  const httpRequestDurationSeconds = meter.createHistogram("http_request_duration_seconds", {
    description: "HTTP request duration in seconds",
    unit: "s",
    advice: {
      explicitBucketBoundaries: DURATION_BUCKET_BOUNDARIES_SECONDS,
    },
  });

  const dbQueryDurationSeconds = meter.createHistogram("db_query_duration_seconds", {
    description: "PostgreSQL query duration in seconds",
    unit: "s",
    advice: {
      explicitBucketBoundaries: DURATION_BUCKET_BOUNDARIES_SECONDS,
    },
  });

  let poolStatsReader: (() => PoolStatsSnapshot) | null = null;
  let outboxOldestAgeReader: (() => number) | null = null;
  let expiredGrantsReader: (() => number) | null = null;

  const dbPoolConnections = meter.createObservableGauge("db_pool_connections", {
    description: "Current PostgreSQL connection pool counts by state",
  });
  dbPoolConnections.addCallback((result) => {
    const stats = poolStatsReader ? poolStatsReader() : { total: 0, idle: 0, waiting: 0 };
    result.observe(stats.total, { state: "total" });
    result.observe(stats.idle, { state: "idle" });
    result.observe(stats.waiting, { state: "waiting" });
  });

  // Two primary backlog-risk gauges are registered only for worker so API does not export false zeroes.
  let outboxOldestPendingAgeSeconds: ObservableGauge | undefined;
  let expiredGrantsUnrevoked: ObservableGauge | undefined;
  if (options.includeWorkerGauges) {
    outboxOldestPendingAgeSeconds = meter.createObservableGauge(
      "outbox_oldest_pending_age_seconds",
      {
        description: "Age in seconds of the oldest unfinished outbox task",
        unit: "s",
      },
    );
    outboxOldestPendingAgeSeconds.addCallback((result) => {
      const value = outboxOldestAgeReader ? outboxOldestAgeReader() : 0;
      result.observe(Number.isFinite(value) && value >= 0 ? value : 0);
    });

    expiredGrantsUnrevoked = meter.createObservableGauge("expired_grants_unrevoked", {
      description: "Number of expired access grants not yet revoked",
    });
    expiredGrantsUnrevoked.addCallback((result) => {
      const value = expiredGrantsReader ? expiredGrantsReader() : 0;
      result.observe(Number.isFinite(value) && value >= 0 ? value : 0);
    });
  }

  return {
    meter,
    httpRequestsTotal,
    httpRequestDurationSeconds,
    dbQueryDurationSeconds,
    dbPoolConnections,
    ...(outboxOldestPendingAgeSeconds ? { outboxOldestPendingAgeSeconds } : {}),
    ...(expiredGrantsUnrevoked ? { expiredGrantsUnrevoked } : {}),
    recordHttpRequest: (method, status, durationSeconds) => {
      const attrs = { method: method.toUpperCase(), status: String(status) };
      httpRequestsTotal.add(1, attrs);
      httpRequestDurationSeconds.record(durationSeconds, attrs);
    },
    recordDbQuery: (operation, status, durationSeconds) => {
      dbQueryDurationSeconds.record(durationSeconds, { operation, status });
    },
    setPoolStatsReader: (reader) => {
      poolStatsReader = reader;
    },
    setOutboxOldestPendingAgeReader: (reader) => {
      outboxOldestAgeReader = reader;
    },
    setExpiredGrantsUnrevokedReader: (reader) => {
      expiredGrantsReader = reader;
    },
  };
}
