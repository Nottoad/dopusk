import {
  type ConnectorErrorReason,
  connectorErrorReasonSchema,
  type OutboxStatus,
  type TaskResponse,
} from "@dopusk/contract";
import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/errors";
import { taskKeys, taskQueryOptions } from "../../services/tasks";

export interface JobPollFailureInfo {
  notPickedUp: boolean;
  waitedSeconds: number;
}

export interface UseJobPollOptions {
  taskId?: number | null;
  pollIntervalsMs?: readonly [number, number];
  maxPolls?: number;
  maxDurationMs?: number;
  invalidateQueryKeys?: readonly QueryKey[];
  onSuccess?: (task: TaskResponse) => void;
  onError?: (task?: TaskResponse, error?: unknown, info?: JobPollFailureInfo) => void;
}

export interface UseJobPollResult {
  taskId: number | null;
  task: TaskResponse | undefined;
  status: OutboxStatus | null;
  isPolling: boolean;
  isDone: boolean;
  isFailed: boolean;
  isTimedOut: boolean;
  errorCode: ConnectorErrorReason | null;
  error: unknown;
  start: (nextTaskId: number) => void;
  reset: () => void;
}

const DEFAULT_POLL_INTERVALS_MS: readonly [number, number] = [2000, 5000];
const DEFAULT_MAX_POLLS = 60;
const DEFAULT_MAX_DURATION_MS = 5 * 60 * 1000;

interface PollSessionMeta {
  key: string;
  baseDataCount: number;
  startedAt: number;
}

// A job still queued with no attempts when polling gave up means no worker took it.
export function isJobNotPickedUp(task: TaskResponse | undefined): boolean {
  return task?.status === "queued" && task.attempts === 0;
}

function resolveConnectorErrorCode(error: unknown): ConnectorErrorReason {
  if (error instanceof ApiError && error.reason) {
    const parsed = connectorErrorReasonSchema.safeParse(error.reason);
    if (parsed.success) {
      return parsed.data;
    }
  }
  return "unknown";
}

export function useJobPoll(options: UseJobPollOptions = {}): UseJobPollResult {
  const {
    taskId: externalTaskId,
    pollIntervalsMs = DEFAULT_POLL_INTERVALS_MS,
    maxPolls = DEFAULT_MAX_POLLS,
    maxDurationMs = DEFAULT_MAX_DURATION_MS,
    invalidateQueryKeys,
    onSuccess,
    onError,
  } = options;

  const effectiveMaxPolls = Math.max(1, Math.floor(maxPolls));
  const effectiveMaxDurationMs = Math.max(1, maxDurationMs);

  const [internalTaskId, setInternalTaskId] = useState<number | null>(null);
  const [runSeq, setRunSeq] = useState(0);
  const [timedOutKey, setTimedOutKey] = useState<string | null>(null);

  const activeTaskId = externalTaskId !== undefined ? externalTaskId : internalTaskId;
  const isActive = activeTaskId !== null && activeTaskId > 0;
  const pollKey = isActive ? `${activeTaskId}:${runSeq}` : null;

  const queryClient = useQueryClient();
  const completedKeyRef = useRef<string | null>(null);
  const sessionRef = useRef<PollSessionMeta | null>(null);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;

  if (pollKey && activeTaskId !== null && activeTaskId > 0 && sessionRef.current?.key !== pollKey) {
    const cachedState = queryClient.getQueryState(taskKeys.detail(activeTaskId));
    sessionRef.current = {
      key: pollKey,
      baseDataCount: cachedState?.dataUpdateCount ?? 0,
      startedAt: Date.now(),
    };
  } else if (!pollKey) {
    sessionRef.current = null;
  }

  const isExplicitlyTimedOut = pollKey !== null && timedOutKey === pollKey;

  const query = useQuery({
    ...taskQueryOptions(activeTaskId ?? 0),
    enabled: isActive && !isExplicitlyTimedOut,
    refetchInterval: (q) => {
      if (q.state.status === "error") {
        return false;
      }
      const currentStatus = q.state.data?.status;
      if (currentStatus === "done" || currentStatus === "failed") {
        return false;
      }
      const session = sessionRef.current;
      const baseDataCount = session?.key === pollKey ? session.baseDataCount : 0;
      const pollsDone = Math.max(0, q.state.dataUpdateCount - baseDataCount);
      if (pollsDone >= effectiveMaxPolls) {
        if (pollKey) {
          setTimedOutKey((prev) => (prev === pollKey ? prev : pollKey));
        }
        return false;
      }
      if (session?.key === pollKey && Date.now() - session.startedAt >= effectiveMaxDurationMs) {
        if (pollKey) {
          setTimedOutKey((prev) => (prev === pollKey ? prev : pollKey));
        }
        return false;
      }
      return pollsDone <= 1 ? pollIntervalsMs[0] : pollIntervalsMs[1];
    },
  });

  const isQueryError = query.isError;
  const queryError = query.error;
  const task = query.data;

  const isServerTerminal = task?.status === "done" || task?.status === "failed";
  const isTimedOut = isActive && !isServerTerminal && !isQueryError && isExplicitlyTimedOut;

  const status: OutboxStatus | null = !isActive
    ? null
    : isQueryError || isTimedOut
      ? "failed"
      : (task?.status ?? "queued");
  const isDone = status === "done";
  const isFailed = status === "failed";
  const isPolling = isActive && status === "queued";
  const errorCode: ConnectorErrorReason | null = !isFailed
    ? null
    : task?.status === "failed"
      ? (task.error ?? "unknown")
      : isQueryError
        ? resolveConnectorErrorCode(queryError)
        : "unknown";

  useEffect(() => {
    if (!pollKey || !isActive || isServerTerminal || isQueryError || isTimedOut) {
      return;
    }
    const startedAt =
      sessionRef.current?.key === pollKey ? sessionRef.current.startedAt : Date.now();
    const remainingMs = Math.max(0, effectiveMaxDurationMs - (Date.now() - startedAt));
    const timer = setTimeout(() => {
      setTimedOutKey(pollKey);
    }, remainingMs);
    return () => {
      clearTimeout(timer);
    };
  }, [effectiveMaxDurationMs, isActive, isQueryError, isServerTerminal, isTimedOut, pollKey]);

  useEffect(() => {
    if (!pollKey || !isActive) {
      completedKeyRef.current = null;
      return;
    }
    const isTerminal = isServerTerminal || isQueryError || isTimedOut;
    if (!isTerminal) {
      return;
    }
    if (completedKeyRef.current === pollKey) {
      return;
    }
    completedKeyRef.current = pollKey;

    if (task?.status === "done" && !isQueryError && !isTimedOut) {
      if (invalidateQueryKeys) {
        for (const key of invalidateQueryKeys) {
          void queryClient.invalidateQueries({ queryKey: key });
        }
      }
      onSuccessRef.current?.(task);
      return;
    }

    const failureCause = isQueryError
      ? queryError
      : isTimedOut
        ? new Error("Job polling limit reached")
        : undefined;
    const startedAt = sessionRef.current?.startedAt;
    onErrorRef.current?.(task, failureCause, {
      notPickedUp: isTimedOut && isJobNotPickedUp(task),
      waitedSeconds: startedAt === undefined ? 0 : Math.round((Date.now() - startedAt) / 1000),
    });
  }, [
    invalidateQueryKeys,
    isActive,
    isQueryError,
    isServerTerminal,
    isTimedOut,
    pollKey,
    queryClient,
    queryError,
    task,
  ]);

  const start = useCallback((nextTaskId: number) => {
    completedKeyRef.current = null;
    setTimedOutKey(null);
    setRunSeq((seq) => seq + 1);
    setInternalTaskId(nextTaskId);
  }, []);

  const reset = useCallback(() => {
    completedKeyRef.current = null;
    setTimedOutKey(null);
    setInternalTaskId(null);
  }, []);

  return {
    taskId: activeTaskId,
    task,
    status,
    isPolling,
    isDone,
    isFailed,
    isTimedOut,
    errorCode,
    error: isQueryError ? queryError : null,
    start,
    reset,
  };
}
