import type { QueryState } from "@tanstack/react-query";
import { useRef } from "react";

export const DEFAULT_APPLY_WAIT_LIMITS = {
  maxPolls: 60,
  maxDurationMs: 5 * 60 * 1000,
};

const DEFAULT_POLL_INTERVALS_MS: readonly [number, number] = [2000, 5000];

interface ApplyWaitLimits {
  maxPolls: number;
  maxDurationMs: number;
}

interface ApplyWaitSession {
  baseDataCount: number;
  startedAt: number;
}

interface ApplyWaitOptions<TData> extends Partial<ApplyWaitLimits> {
  key?: number;
  isPending: (data: TData | undefined) => boolean;
}

export function getApplyWaitInterval(
  session: ApplyWaitSession,
  dataUpdateCount: number,
  { maxPolls, maxDurationMs }: ApplyWaitLimits,
  pollIntervalsMs = DEFAULT_POLL_INTERVALS_MS,
): number | false {
  const polls = Math.max(0, dataUpdateCount - session.baseDataCount);
  if (polls >= maxPolls || Date.now() - session.startedAt >= maxDurationMs) {
    return false;
  }
  return polls <= 1 ? pollIntervalsMs[0] : pollIntervalsMs[1];
}

export function useApplyWait<TData>({
  key,
  isPending,
  maxPolls = DEFAULT_APPLY_WAIT_LIMITS.maxPolls,
  maxDurationMs = DEFAULT_APPLY_WAIT_LIMITS.maxDurationMs,
}: ApplyWaitOptions<TData>) {
  const sessionRef = useRef<(ApplyWaitSession & { key?: number }) | null>(null);

  return ({ state }: { state: QueryState<TData> }): number | false => {
    if (state.status === "error" || !isPending(state.data)) {
      sessionRef.current = null;
      return false;
    }

    if (!sessionRef.current || sessionRef.current.key !== key) {
      sessionRef.current = { key, baseDataCount: state.dataUpdateCount, startedAt: Date.now() };
    }

    return getApplyWaitInterval(sessionRef.current, state.dataUpdateCount, {
      maxPolls,
      maxDurationMs,
    });
  };
}
