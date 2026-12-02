import { type AppConfig, redactSecrets, scheduleIntervalToCron } from "@dopusk/config";
import { GitLabSecretRejectedError } from "@dopusk/connector-gitlab";
import type {
  ConnectionCheck,
  Connector,
  ExternalMember,
  ExternalObject,
} from "@dopusk/connector-kit";
import {
  applySystemSnapshot,
  enqueueOutboxTask,
  type OutboxRegistry,
  saveSystemFavicon,
  TaskError,
  type WorkerLogger,
  type WorkerScheduleRegistration,
} from "@dopusk/core";
import type { PgBoss } from "pg-boss";
import { resolveSystemAndConnector, toTaskError } from "./common";
import { type FaviconFetchFn, fetchSystemFavicon } from "./favicon";

export interface SnapshotHandlerDeps {
  config: AppConfig;
  resolveConnector: (systemCode: string) => Connector;
  secretValues?: readonly string[];
  logger?: WorkerLogger;
  onSecretRejected?: (systemCode: string, error: unknown) => Promise<void>;
  faviconFetch?: FaviconFetchFn;
  faviconTimeoutMs?: number;
}

export function intervalMsToCron(intervalMs: number): string {
  const cron = scheduleIntervalToCron(intervalMs);
  if (cron === null) {
    throw new RangeError(`Interval ${intervalMs}ms does not map to an exact cron schedule`);
  }
  return cron;
}

function summarizeCheckMessage(
  checkResult: ConnectionCheck,
  secretValues: readonly string[],
): string | undefined {
  const parts: string[] = [];
  if (checkResult.missingPermissions.length > 0) {
    parts.push(`Missing permissions: ${checkResult.missingPermissions.join(", ")}`);
  }
  if (checkResult.warnings.length > 0) {
    parts.push(...checkResult.warnings);
  }
  if (parts.length === 0) {
    return undefined;
  }
  return redactSecrets(parts.join("; "), secretValues);
}

// A failed check always stores a reason code: an error the connector did not classify
// means the system is unavailable.
function toCheckTaskError(
  error: unknown,
  secretValues: readonly string[],
  systemCode: string,
): never {
  try {
    toTaskError(error, secretValues, systemCode);
  } catch (taskError) {
    if (taskError instanceof TaskError && taskError.code === undefined) {
      throw new TaskError(taskError.kind, taskError.message, {
        code: "system_unavailable",
        cause: taskError.cause,
      });
    }
    throw taskError;
  }
}

export function registerSnapshotHandlers(
  registry: OutboxRegistry,
  deps: SnapshotHandlerDeps,
): OutboxRegistry {
  const secretValues = deps.secretValues ?? [];

  registry.register("check_connection", {
    execute: async (task, ctx) => {
      const { systemCode, connector } = await resolveSystemAndConnector(ctx, task.systemId, deps);
      let checkResult: ConnectionCheck;
      try {
        checkResult = await connector.check();
      } catch (error) {
        await deps.onSecretRejected?.(systemCode, error);
        toCheckTaskError(error, secretValues, systemCode);
      }

      const missingPermissions = checkResult.missingPermissions.map((perm) =>
        redactSecrets(perm, secretValues),
      );
      const warnings = checkResult.warnings.map((warning) => redactSecrets(warning, secretValues));
      const version =
        checkResult.version !== undefined
          ? redactSecrets(checkResult.version, secretValues)
          : undefined;
      const message = summarizeCheckMessage(checkResult, secretValues);
      if (checkResult.missingPermissions.includes("authentication")) {
        await deps.onSecretRejected?.(
          systemCode,
          new GitLabSecretRejectedError(
            message ?? "Connector rejected credentials during connection check",
          ),
        );
      }

      const ok = checkResult.reachable && missingPermissions.length === 0;
      return {
        ok,
        reachable: checkResult.reachable,
        ...(version !== undefined ? { version } : {}),
        missingPermissions,
        warnings,
        checkedAt: ctx.clock.now().toISOString(),
        ...(message !== undefined ? { message } : {}),
        ...(ok
          ? {}
          : { error: { code: checkResult.reachable ? "system_denied" : "system_unavailable" } }),
      };
    },
  });

  registry.register("refresh_snapshot", {
    execute: async (task, ctx) => {
      const { systemId, systemCode, connector } = await resolveSystemAndConnector(
        ctx,
        task.systemId,
        deps,
      );

      let objects: readonly ExternalObject[];
      const membersByGroup = new Map<string, readonly ExternalMember[]>();
      try {
        objects = await connector.listObjects();
        for (const obj of objects) {
          if (obj.kind === "group") {
            const members = await connector.listMembers(obj.externalId);
            membersByGroup.set(obj.externalId, members);
          }
        }
      } catch (error) {
        await deps.onSecretRejected?.(systemCode, error);
        toTaskError(error, secretValues, systemCode);
      }

      const snapshotResult = await applySystemSnapshot(ctx.db, {
        systemId,
        systemCode,
        identitySystemCode: deps.config.auth.identitySystem,
        objects,
        membersByGroup,
        clock: ctx.clock,
      });

      const systemConfig = deps.config.systems.find((system) => system.code === systemCode);
      const baseUrl =
        systemConfig && typeof systemConfig.connection.baseUrl === "string"
          ? systemConfig.connection.baseUrl
          : undefined;

      let faviconSummary = "skipped: no baseUrl configured";
      if (baseUrl !== undefined) {
        try {
          const faviconResult = await fetchSystemFavicon(baseUrl, {
            fetch: deps.faviconFetch,
            timeoutMs: deps.faviconTimeoutMs,
            secretValues,
          });
          faviconSummary = faviconResult.summary;
          if (faviconResult.ok) {
            await saveSystemFavicon(ctx.db, {
              systemId,
              icon: faviconResult.icon,
              iconType: faviconResult.iconType,
              iconAt: ctx.clock.now(),
            });
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          faviconSummary = redactSecrets(`failed: ${message}`, secretValues)
            .replaceAll(/[\r\n]+/g, " ")
            .trim();
        }
      }

      return {
        snapshotAt: snapshotResult.snapshotAt.toISOString(),
        groups: snapshotResult.counts.groups,
        roles: snapshotResult.counts.roles,
        accounts: snapshotResult.counts.accounts,
        memberships: snapshotResult.counts.memberships,
        accountsCreated: snapshotResult.counts.accountsCreated,
        accountsLinked: snapshotResult.counts.accountsLinked,
        peopleEnriched: snapshotResult.counts.peopleEnriched,
        favicon: faviconSummary,
      };
    },
  });

  return registry;
}

export function createSnapshotRefreshSchedule(
  config: AppConfig,
  boss: PgBoss,
): WorkerScheduleRegistration {
  return {
    name: "snapshot.refresh",
    cron: intervalMsToCron(config.snapshot.interval),
    handler: async (ctx) => {
      if (config.systems.length === 0) {
        return;
      }
      const codes = config.systems.map((system) => system.code);
      const systems = await ctx.db
        .selectFrom("target_system")
        .select(["id"])
        .where("code", "in", codes)
        .execute();

      if (systems.length === 0) {
        return;
      }

      await ctx.db.transaction().execute(async (trx) => {
        for (const system of systems) {
          if (ctx.signal.aborted) {
            break;
          }
          await enqueueOutboxTask(
            trx,
            boss,
            {
              operation: "refresh_snapshot",
              systemId: system.id,
              requestedBy: null,
            },
            { outboxConfig: config.outbox },
          );
        }
      });
    },
  };
}
