import type { AdminSystemSummary, ConnectorErrorReason, ReconcileMode } from "@dopusk/contract";
import { formatTime, getReasonText } from "@dopusk/i18n";
import {
  Button,
  EmptyState,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  SkeletonRows,
  StatusBadge,
  SystemMark,
  useToast,
} from "@dopusk/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  adminSettingsQueryOptions,
  adminSystemsQueryOptions,
  checkSystemConnectionMutationOptions,
  refreshSystemSnapshotMutationOptions,
  setupKeys,
  systemKeys,
} from "../../services";
import { BlockErrorState } from "../shell/StateScreens";
import { SnapshotData } from "../snapshot/SnapshotData";
import { type JobFailure, toJobFailure, useJobFailureText } from "../tasks/jobFailure";
import { useJobPoll } from "../tasks/useJobPoll";
import { HelpPanel, StepActions, StepFrame } from "./SetupLayout";

// A job nobody picks up within this window is reported as a missing worker.
const WORKER_WAIT_MS = 60_000;

type RowPhase =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "snapshot" }
  | { kind: "failed"; failure?: JobFailure; message?: string };

function useModeLabel() {
  const { t } = useI18n();
  return (mode: ReconcileMode): string => {
    switch (mode) {
      case "off":
        return t("systems.mode.off");
      case "observe":
        return t("systems.mode.observe");
      case "enforce":
        return t("systems.mode.enforce");
    }
  };
}

interface SystemRowProps {
  system: AdminSystemSummary;
  runAllSeq: number;
}

function SystemRow({ system, runAllSeq }: SystemRowProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const modeLabel = useModeLabel();
  const failureText = useJobFailureText();

  const checkMutation = useMutation(checkSystemConnectionMutationOptions());
  const refreshMutation = useMutation(refreshSystemSnapshotMutationOptions());
  const [phase, setPhase] = useState<RowPhase>({ kind: "idle" });
  const [checkTaskId, setCheckTaskId] = useState<number | null>(null);
  const [refreshTaskId, setRefreshTaskId] = useState<number | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const fail = (failure: JobFailure, message?: string) => {
    setCheckTaskId(null);
    setRefreshTaskId(null);
    setPhase({ kind: "failed", failure, message });
  };

  const refreshPoll = useJobPoll({
    taskId: refreshTaskId,
    maxDurationMs: WORKER_WAIT_MS,
    invalidateQueryKeys: [systemKeys.adminList, setupKeys.all],
    onSuccess: () => {
      setRefreshTaskId(null);
      setPhase({ kind: "idle" });
      toast.showSuccess(t("setup.systems.toastReady", { system: system.name }));
    },
    onError: (task, _error, info) => fail(toJobFailure(task?.error, info)),
  });

  const startRefresh = () => {
    setPhase({ kind: "snapshot" });
    refreshMutation.mutate(system.code, {
      onSuccess: (accepted) => setRefreshTaskId(accepted.taskId),
      onError: (err) => fail({ code: reasonOf(err) }),
    });
  };

  const checkPoll = useJobPoll({
    taskId: checkTaskId,
    maxDurationMs: WORKER_WAIT_MS,
    invalidateQueryKeys: [systemKeys.adminList],
    onSuccess: (task) => {
      setCheckTaskId(null);
      // A finished check can still report an unreachable system or missing rights.
      if (task.result?.ok === false) {
        const message = typeof task.result.message === "string" ? task.result.message : undefined;
        setPhase({ kind: "failed", message });
        return;
      }
      startRefresh();
    },
    onError: (task, _error, info) => fail(toJobFailure(task?.error, info)),
  });

  const run = () => {
    if (phaseRef.current.kind === "checking" || phaseRef.current.kind === "snapshot") return;
    setPhase({ kind: "checking" });
    checkMutation.mutate(system.code, {
      onSuccess: (accepted) => setCheckTaskId(accepted.taskId),
      onError: (err) => fail({ code: reasonOf(err) }),
    });
  };

  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (runAllSeq > 0) runRef.current();
  }, [runAllSeq]);

  const busy = phase.kind === "checking" || phase.kind === "snapshot";
  const polling = checkPoll.isPolling || refreshPoll.isPolling;
  const lastCheck = system.lastCheck;

  const status = (() => {
    if (phase.kind === "checking") {
      return <StatusBadge label={t("setup.systems.checking")} tone="now" shape="progress" />;
    }
    if (phase.kind === "snapshot") {
      return <StatusBadge label={t("setup.systems.gettingSnapshot")} tone="now" shape="progress" />;
    }
    if (phase.kind === "failed") {
      return (
        <>
          <StatusBadge label={t("systems.notConnected")} tone="err" shape="cross" />
          <span className="sm mu">
            {phase.failure
              ? failureText(phase.failure)
              : (phase.message ?? getReasonText(locale, "connector", "unknown"))}
          </span>
        </>
      );
    }
    if (lastCheck?.ok) {
      return (
        <div className="row" style={{ gap: 8 }}>
          <StatusBadge label={t("systems.connected")} tone="default" shape="check" />
          <span className="sm mu mono">{formatTime(lastCheck.checkedAt, locale)}</span>
        </div>
      );
    }
    if (lastCheck) {
      return (
        <>
          <StatusBadge label={t("systems.notConnected")} tone="err" shape="cross" />
          <span className="sm mu">
            {lastCheck.message ?? getReasonText(locale, "connector", "unknown")}
          </span>
        </>
      );
    }
    return <StatusBadge label={t("systems.notChecked")} tone="muted" shape="circle" />;
  })();

  const needsPermissionsHint =
    system.type === "keycloak" && (phase.kind === "failed" || lastCheck?.ok === false);

  return (
    <div className="li setup-sys">
      <SystemMark
        name={system.name}
        code={system.code}
        mark={system.mark}
        iconAt={system.iconAt}
        size={32}
      />
      <div className="setup-sys-main">
        <Link
          to="/systems/$code"
          params={{ code: system.code }}
          className="b cut"
          title={system.name}
        >
          {system.name}
        </Link>
        <span className="sm mu cut">
          {system.type} ·{" "}
          {t("setup.systems.reconcile", { mode: modeLabel(system.reconcileCeiling) })}
        </span>
        {system.effectiveCeiling === "enforce" ? (
          <span className="sm setup-warn">{t("setup.systems.enforceWarning")}</span>
        ) : null}
        {needsPermissionsHint ? (
          <span className="sm mu">{t("setup.systems.permissionsHint")}</span>
        ) : null}
      </div>
      <div className="setup-sys-state">
        {status}
        <SnapshotData snapshotAt={system.snapshotAt} snapshotMissing={system.snapshotMissing} />
      </div>
      <div className="setup-sys-act">
        <Button
          variant="secondary"
          size="sm"
          busy={busy || polling}
          busyLabel={
            phase.kind === "snapshot"
              ? t("setup.systems.gettingSnapshot")
              : t("setup.systems.checking")
          }
          aria-label={t("setup.systems.checkAria", { system: system.name })}
          onClick={run}
        >
          {t("setup.systems.check")}
        </Button>
      </div>
    </div>
  );
}

function reasonOf(err: unknown): ConnectorErrorReason {
  return err instanceof ApiError && err.reason ? (err.reason as ConnectorErrorReason) : "unknown";
}

export interface SetupSystemsStepProps {
  onNext: () => void;
  onBack: () => void;
  open: boolean;
}

export function SetupSystemsStep({ onNext, onBack, open }: SetupSystemsStepProps) {
  const { t, locale } = useI18n();
  const modeLabel = useModeLabel();
  const systemsQuery = useQuery(adminSystemsQueryOptions());
  const settingsQuery = useQuery(adminSettingsQueryOptions());
  const [runAllSeq, setRunAllSeq] = useState(0);

  const systems = systemsQuery.data?.items ?? [];
  const override = settingsQuery.data?.config.reconcileCeiling;

  const help = (
    <HelpPanel title={t("setup.systems.helpTitle")}>
      <p>{t("setup.systems.helpBody")}</p>
    </HelpPanel>
  );

  return (
    <StepFrame
      help={help}
      actions={
        <StepActions
          primary={{ label: t("setup.continue"), onClick: onNext }}
          onBack={onBack}
          hint={open ? t("setup.notDoneHint") : undefined}
        />
      }
    >
      <Panel>
        <PanelHeader
          title={t("setup.systems.title")}
          subtitle={t("setup.systems.subtitle")}
          actions={
            systems.length > 0 ? (
              <Button variant="secondary" size="sm" onClick={() => setRunAllSeq((seq) => seq + 1)}>
                {t("setup.systems.checkAll")}
              </Button>
            ) : undefined
          }
        />
        <PanelBody>
          {systemsQuery.isLoading ? (
            <SkeletonRows rows={3} />
          ) : systemsQuery.isError && !systemsQuery.data ? (
            <BlockErrorState
              description={getErrorDisplay(systemsQuery.error, locale).description}
              onRetry={() => void systemsQuery.refetch()}
            />
          ) : systems.length === 0 ? (
            <EmptyState
              art="empty"
              title={t("setup.systems.emptyTitle")}
              description={t("setup.systems.emptyBody")}
            />
          ) : (
            systems.map((system) => (
              <SystemRow key={system.code} system={system} runAllSeq={runAllSeq} />
            ))
          )}
        </PanelBody>
        {systems.length > 0 ? (
          <PanelFooter
            note={
              override
                ? `${t("setup.systems.footer")} ${t("setup.systems.overrideNote", { mode: modeLabel(override) })}`
                : t("setup.systems.footer")
            }
          />
        ) : null}
      </Panel>
    </StepFrame>
  );
}
