import {
  type AppConfig,
  ConfigError,
  type ConfigIssue,
  getConfigSecretValues,
  redactSecrets,
} from "@dopusk/config";
import { GITLAB_CONNECTOR_TYPE, gitlabConnectionSchema } from "@dopusk/connector-gitlab/schema";
import {
  KEYCLOAK_CONNECTOR_TYPE,
  keycloakConnectionSchema,
} from "@dopusk/connector-keycloak/schema";
import type { Connector, ConnectorRegistry } from "@dopusk/connector-kit";
import {
  type Clock,
  createAutoCancelSchedule,
  createOutboxRegistry,
  createWorkerRunner,
  type OutboxMetricsRecorder,
  type OutboxRegistry,
  recordStartupReconcileCeilings,
  type ScheduledTaskHandler,
  type WorkerScheduleOptions,
  type WorkerScheduleRegistration,
} from "@dopusk/core";
import { checkSchemaVersion, createWorkerBoss, type DopuskDatabase } from "@dopusk/db";
import {
  createNotifier,
  createNotifyOutboxHandler,
  type FetchFn,
  isNotificationEventName,
  type NotifyMetricsRecorder,
} from "@dopusk/notify";
import type { AppLogger, ObservabilityRuntime } from "@dopusk/observability";
import type { PgBoss } from "pg-boss";
import {
  createDefaultConnectorRegistry,
  createSystemConnectorResolver,
  validateConfiguredConnectorTypes,
} from "./connectors";
import { registerApplyHandler } from "./handlers/apply";
import { createExpirySchedule } from "./handlers/expiry";
import type { FaviconFetchFn } from "./handlers/favicon";
import { registerGrantHandlers } from "./handlers/grants";
import { wrapRegistryWithOffboardingHooks } from "./handlers/offboarding";
import { registerOnboardingAccountHandlers } from "./handlers/onboarding";
import { withReconcileAfterSnapshot } from "./handlers/reconcile";
import { createRemindersSchedule } from "./handlers/reminders";
import { registerResolveDriftHandler } from "./handlers/resolve-drift";
import { createExpiredGrantsMonitor } from "./handlers/revoke";
import {
  createSecretExpirySchedule,
  refreshSecretExpiryMetrics,
  reportSecretRejected,
  type SecretAlertDeps,
} from "./handlers/secrets";
import { createSnapshotRefreshSchedule, registerSnapshotHandlers } from "./handlers/snapshot";
import { createWorkerHealthHandler } from "./health";
import { createWorkerMetricsMonitor } from "./metrics";

export {
  createDefaultConnectorRegistry,
  createSystemConnectorResolver,
  validateConfiguredConnectorTypes,
} from "./connectors";
export {
  type AccountHandlerDeps,
  type ResendEmailConnector,
  registerAccountHandlers,
} from "./handlers/accounts";
export {
  type ApplyHandlerDeps,
  registerApplyHandler,
} from "./handlers/apply";
export {
  createExpirySchedule,
  EXPIRY_SCHEDULE,
  type ExpiryScheduleDeps,
} from "./handlers/expiry";
export {
  DEFAULT_FAVICON_TIMEOUT_MS,
  detectFaviconType,
  extractFaviconLinksFromHtml,
  type FaviconFetchFn,
  type FaviconMimeType,
  type FetchFaviconResult,
  type FetchSystemFaviconOptions,
  fetchSystemFavicon,
  MAX_FAVICON_HTML_BYTES,
  MAX_FAVICON_ICON_BYTES,
  MAX_FAVICON_LINKS,
} from "./handlers/favicon";
export { type GrantHandlerDeps, registerGrantHandlers } from "./handlers/grants";
export {
  type OffboardingHandlerDeps,
  wrapRegistryWithOffboardingHooks,
} from "./handlers/offboarding";
export {
  type OnboardingHandlerDeps,
  onOnboardingEnsureAccountFailure,
  onOnboardingEnsureAccountSuccess,
  registerOnboardingAccountHandlers,
} from "./handlers/onboarding";
export {
  protectedAccountsForSystem,
  type ReconcileHandlerDeps,
  withReconcileAfterSnapshot,
} from "./handlers/reconcile";
export {
  createRemindersSchedule,
  REMINDERS_CRON,
  REMINDERS_SCHEDULE,
  type RemindersScheduleDeps,
} from "./handlers/reminders";
export {
  type ResolveDriftHandlerDeps,
  registerResolveDriftHandler,
} from "./handlers/resolve-drift";
export {
  createExpiredGrantsMonitor,
  type ExpiredGrantsMonitor,
  type ExpiredGrantsMonitorDeps,
} from "./handlers/revoke";
export {
  SECRET_EXPIRY_CRON,
  SECRET_EXPIRY_SCHEDULE,
} from "./handlers/secrets";
export {
  createSnapshotRefreshSchedule,
  intervalMsToCron,
  registerSnapshotHandlers,
  type SnapshotHandlerDeps,
} from "./handlers/snapshot";
export {
  createWorkerHealthHandler,
  type WorkerHealthOptions,
  type WorkerHealthPayload,
} from "./health";

export interface WorkerDeps {
  config: AppConfig;
  db: DopuskDatabase;
  clock: Clock;
  boss?: PgBoss;
  registry?: OutboxRegistry;
  connectorRegistry?: ConnectorRegistry;
  resolveConnector?: (systemCode: string) => Connector;
  schedules?: readonly WorkerScheduleRegistration[];
  port?: number;
  hostname?: string;
  logger?: AppLogger;
  metrics?: OutboxMetricsRecorder;
  observability?: ObservabilityRuntime;
  notifyMetrics?: NotifyMetricsRecorder;
  notifyFetch?: FetchFn;
  notifyTimeoutMs?: number;
  faviconFetch?: FaviconFetchFn;
  faviconTimeoutMs?: number;
  pollingIntervalSeconds?: number;
  localConcurrency?: number;
  metricsRefreshIntervalMs?: number;
}

export interface WorkerRuntime {
  readonly port: number | undefined;
  readonly boss: PgBoss;
  readonly registry: OutboxRegistry;
  schedule: (
    name: string,
    cron: string,
    handler: ScheduledTaskHandler,
    options?: WorkerScheduleOptions,
  ) => Promise<void>;
  handle: (request: Request) => Response;
  start: () => Promise<void>;
  stop: () => Promise<void>;
}

const DEFAULT_PORT = 3001;
const DEFAULT_HOSTNAME = "0.0.0.0";

export class SchemaVersionError extends Error {
  readonly tableExists: boolean;
  readonly missingMigrations: readonly string[];

  constructor(
    message: string,
    options: { tableExists: boolean; missingMigrations: readonly string[] },
  ) {
    super(message);
    this.name = "SchemaVersionError";
    this.tableExists = options.tableExists;
    this.missingMigrations = options.missingMigrations;
  }
}

async function assertWorkerSchemaVersion(db: DopuskDatabase): Promise<void> {
  const status = await checkSchemaVersion(db);
  if (status.ok) return;

  const missing =
    status.missingMigrations.length > 0 ? status.missingMigrations.join(", ") : "none";
  const reason = status.tableExists
    ? `Database schema is older than worker migrations (missing: ${missing})`
    : `Database schema is uninitialized or older than worker migrations (missing: ${missing})`;
  throw new SchemaVersionError(`${reason}. Run "dopusk migrate" before starting worker.`, {
    tableExists: status.tableExists,
    missingMigrations: status.missingMigrations,
  });
}

export function collectConfigSecretValues(config: AppConfig): string[] {
  return getConfigSecretValues(config);
}

const EXPECTED_CONNECTOR_SECRET_KEY: Readonly<Record<string, string>> = {
  [KEYCLOAK_CONNECTOR_TYPE]: "clientSecretEnv",
  [GITLAB_CONNECTOR_TYPE]: "tokenEnv",
};

function throwConfigIssues(issues: readonly ConfigIssue[], secretValues: readonly string[]): void {
  if (issues.length > 0) {
    const summary = issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ");
    throw new ConfigError(redactSecrets(`Invalid configuration: ${summary}`, secretValues), issues);
  }
}

function validateConfiguredConnections(config: AppConfig, secretValues: readonly string[]): void {
  const issues: ConfigIssue[] = [];
  for (let idx = 0; idx < config.systems.length; idx += 1) {
    const system = config.systems[idx];
    if (!system) continue;
    const schema =
      system.type === KEYCLOAK_CONNECTOR_TYPE
        ? keycloakConnectionSchema
        : system.type === GITLAB_CONNECTOR_TYPE
          ? gitlabConnectionSchema
          : undefined;
    if (!schema) continue;
    const parsed = schema.safeParse(system.connection);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({
          path: ["systems", idx, "connection", ...issue.path].map(String).join("."),
          message: redactSecrets(issue.message, secretValues),
        });
      }
    }
  }
  throwConfigIssues(issues, secretValues);
}

function validateConfiguredSecrets(config: AppConfig, secretValues: readonly string[]): void {
  const issues: ConfigIssue[] = [];
  for (let idx = 0; idx < config.systems.length; idx += 1) {
    const system = config.systems[idx];
    if (!system) continue;
    const expectedKey = EXPECTED_CONNECTOR_SECRET_KEY[system.type];
    if (!expectedKey) continue;

    if (!Object.hasOwn(system.secrets, expectedKey)) {
      issues.push({
        path: `systems.${idx}.secrets`,
        message: `Missing required secret key "${expectedKey}" for ${system.type} connector`,
      });
    }
    for (const key of Object.keys(system.secrets)) {
      if (key !== expectedKey) {
        issues.push({
          path: `systems.${idx}.secrets.${key}`,
          message: `Unexpected secret key "${key}" for ${system.type} connector; expected "${expectedKey}"`,
        });
      }
    }
  }
  throwConfigIssues(issues, secretValues);
}

function validateConfiguredNotifyRoutes(config: AppConfig, secretValues: readonly string[]): void {
  const issues: ConfigIssue[] = [];
  for (const eventKey of Object.keys(config.notify.routes)) {
    if (eventKey !== "*" && !isNotificationEventName(eventKey)) {
      issues.push({
        path: `notify.routes.${eventKey}`,
        message: `Unknown notification event "${eventKey}"`,
      });
    }
  }
  throwConfigIssues(issues, secretValues);
}

export function createWorker(deps: WorkerDeps): WorkerRuntime {
  const port = deps.port ?? DEFAULT_PORT;
  const hostname = deps.hostname ?? DEFAULT_HOSTNAME;
  const secretValues = collectConfigSecretValues(deps.config);
  const connectorRegistry = deps.connectorRegistry ?? createDefaultConnectorRegistry(deps.clock);
  validateConfiguredNotifyRoutes(deps.config, secretValues);
  if (!deps.registry && !deps.resolveConnector) {
    validateConfiguredConnectorTypes(deps.config, connectorRegistry);
    validateConfiguredConnections(deps.config, secretValues);
    validateConfiguredSecrets(deps.config, secretValues);
  }
  const resolveConnector =
    deps.resolveConnector ??
    createSystemConnectorResolver(deps.config, connectorRegistry, secretValues);

  const boss =
    deps.boss ??
    (() => {
      const dbUrl = deps.config.secrets.dbUrl;
      if (!dbUrl) {
        throw new ConfigError("Missing required database URL", [
          { path: "db.urlEnv", message: "Missing required database URL" },
        ]);
      }
      return createWorkerBoss(dbUrl);
    })();

  const logger = deps.logger ?? deps.observability?.logger;
  const expiredGrantsMonitor = createExpiredGrantsMonitor({
    db: deps.db,
    clock: deps.clock,
    observability: deps.observability,
  });
  const workerMetricsMonitor = createWorkerMetricsMonitor({
    db: deps.db,
    clock: deps.clock,
    config: deps.config,
    observability: deps.observability,
    refreshIntervalMs: deps.metricsRefreshIntervalMs,
    onRefresh: () => expiredGrantsMonitor.refresh(),
  });

  const notifier = createNotifier({ boss, config: deps.config, outboxConfig: deps.config.outbox });
  const secretAlerts: SecretAlertDeps = {
    config: deps.config,
    db: deps.db,
    clock: deps.clock,
    notifier,
    secretValues,
    logger,
  };

  let registry = deps.registry;
  if (!registry) {
    registry = wrapRegistryWithOffboardingHooks(createOutboxRegistry(), {
      config: deps.config,
      boss,
    });
    registerOnboardingAccountHandlers(
      registry,
      {
        config: deps.config,
        resolveConnector,
        secretValues,
        logger,
        onSecretRejected: (systemCode, error) =>
          reportSecretRejected(secretAlerts, systemCode, error),
      },
      {
        config: deps.config,
        boss,
        secretValues,
        logger,
      },
    );
    registerApplyHandler(registry, {
      config: deps.config,
      resolveConnector,
      notifier,
      secretValues,
      logger,
      onSecretRejected: (systemCode, error) =>
        reportSecretRejected(secretAlerts, systemCode, error),
    });
    registerGrantHandlers(registry, {
      config: deps.config,
      boss,
      resolveConnector,
      secretValues,
      logger,
      onSecretRejected: (systemCode, error) =>
        reportSecretRejected(secretAlerts, systemCode, error),
    });
    registerResolveDriftHandler(registry, {
      config: deps.config,
      resolveConnector,
      notifier,
      secretValues,
      logger,
      onSecretRejected: (systemCode, error) =>
        reportSecretRejected(secretAlerts, systemCode, error),
    });
    registerSnapshotHandlers(registry, {
      config: deps.config,
      resolveConnector,
      secretValues,
      logger,
      onSecretRejected: (systemCode, error) =>
        reportSecretRejected(secretAlerts, systemCode, error),
      faviconFetch: deps.faviconFetch,
      faviconTimeoutMs: deps.faviconTimeoutMs,
    });
    registry = withReconcileAfterSnapshot(registry, {
      config: deps.config,
      boss,
      secretValues,
      logger,
    });
  }

  if (!registry.has("notify")) {
    registry.register(
      "notify",
      createNotifyOutboxHandler({
        config: deps.config,
        fetch: deps.notifyFetch,
        logger,
        metrics: deps.notifyMetrics,
        secretValues,
        requestTimeoutMs: deps.notifyTimeoutMs,
      }),
    );
  }

  const defaultSchedules: WorkerScheduleRegistration[] = [
    createAutoCancelSchedule({
      notify: (trx, event) => notifier.notify(trx, event),
      logger,
      secretValues,
    }),
    ...(registry.has("sync_grant")
      ? [
          createExpirySchedule({
            config: deps.config,
            boss,
            secretValues,
            logger,
            onRun: async () => {
              await expiredGrantsMonitor.refresh();
            },
          }),
        ]
      : []),
    ...(registry.has("notify") ? [createRemindersSchedule({ config: deps.config, boss })] : []),
    ...(registry.has("refresh_snapshot") && deps.config.systems.length > 0
      ? [createSnapshotRefreshSchedule(deps.config, boss)]
      : []),
    createSecretExpirySchedule({ ...secretAlerts, resolveConnector }),
  ];

  const runner = createWorkerRunner({
    db: deps.db,
    boss,
    clock: deps.clock,
    registry,
    schedules: (deps.schedules ?? defaultSchedules).map((reg) =>
      workerMetricsMonitor.wrapSchedule(reg),
    ),
    secretValues,
    metrics: workerMetricsMonitor.wrapOutboxMetrics(
      expiredGrantsMonitor.wrapOutboxMetrics(deps.metrics),
    ),
    logger,
    pollingIntervalSeconds: deps.pollingIntervalSeconds,
    localConcurrency: deps.localConcurrency,
  });

  let server: ReturnType<typeof Bun.serve> | undefined;
  let started = false;
  let queueRunning = false;

  boss.on("stopped", () => {
    queueRunning = false;
  });

  const handleHealthRequest = createWorkerHealthHandler({
    isQueueRunning: () => queueRunning,
  });

  return {
    get port() {
      return server?.port;
    },
    boss,
    registry,
    schedule: (name, cron, handler, options) =>
      runner.schedule(
        name,
        cron,
        workerMetricsMonitor.wrapSchedule({ name, cron, handler, options }).handler,
        options,
      ),
    handle: (request) => handleHealthRequest(request),
    start: async () => {
      if (started) return;
      await assertWorkerSchemaVersion(deps.db);
      await workerMetricsMonitor.refresh();
      workerMetricsMonitor.start();
      await refreshSecretExpiryMetrics({ ...secretAlerts, resolveConnector });
      await recordStartupReconcileCeilings({
        config: deps.config,
        db: deps.db,
        clock: deps.clock,
        secretValues,
        logger,
      });
      await runner.start();
      queueRunning = true;
      try {
        server = Bun.serve({
          port,
          hostname,
          fetch: (request) => handleHealthRequest(request),
        });
        started = true;
      } catch (error) {
        queueRunning = false;
        workerMetricsMonitor.stop();
        await runner.stop().catch(() => {});
        throw error;
      }
    },
    stop: async () => {
      queueRunning = false;
      if (!started && !server) return;
      started = false;
      workerMetricsMonitor.stop();
      try {
        await server?.stop(true);
      } finally {
        server = undefined;
        await runner.stop();
      }
    },
  };
}
