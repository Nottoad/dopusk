import type { ConnectorErrorReason } from "@dopusk/contract";
import { formatTime, getReasonText } from "@dopusk/i18n";
import { Button, StatusBadge, Tag } from "@dopusk/ui";
import { useI18n } from "../../lib/i18n";
import { toIsoStringOrNull } from "../drift/driftHelpers";

export const DEFAULT_SNAPSHOT_STALE_MS = 60 * 60 * 1000;

export interface SnapshotDataProps {
  snapshotAt: string | Date | null | undefined;
  snapshotMissing?: boolean;
  now?: Date;
  staleAfterMs?: number;
  isRefreshing?: boolean;
  errorCode?: ConnectorErrorReason | null;
  errorText?: string;
  onRefresh?: () => void;
  refreshAriaLabel?: string;
}

export function SnapshotData({
  snapshotAt: snapshotAtInput,
  snapshotMissing = false,
  now,
  staleAfterMs = DEFAULT_SNAPSHOT_STALE_MS,
  isRefreshing = false,
  errorCode = null,
  errorText,
  onRefresh,
  refreshAriaLabel,
}: SnapshotDataProps) {
  const { t, locale } = useI18n();

  const snapshotAt = toIsoStringOrNull(snapshotAtInput);
  const hasSnapshot = !snapshotMissing && typeof snapshotAt === "string" && snapshotAt.length > 0;
  const currentMs = (now ?? new Date()).getTime();
  const snapshotMs = hasSnapshot ? new Date(snapshotAt).getTime() : NaN;
  const isStale =
    hasSnapshot && Number.isFinite(snapshotMs) && currentMs - snapshotMs > staleAfterMs;

  const formattedTime = hasSnapshot ? formatTime(snapshotAt, locale) : "";

  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      {hasSnapshot ? (
        <span className={isStale ? "sm st warn" : "sm mu"}>
          {t("common.dataAsOf", { time: formattedTime })}
        </span>
      ) : (
        <span className="sm mu">{t("common.noDataYet")}</span>
      )}

      {isStale ? <Tag tone="warn">{t("common.snapshotOlder")}</Tag> : null}

      {isRefreshing && !onRefresh ? (
        <StatusBadge label={t("common.sending")} tone="now" shape="progress" />
      ) : null}

      {errorText || errorCode ? (
        <span className="sm st err">
          {errorText ?? (errorCode ? getReasonText(locale, "connector", errorCode) : "")}
        </span>
      ) : null}

      {onRefresh ? (
        <Button
          variant="tertiary"
          size="sm"
          aria-label={refreshAriaLabel}
          busy={isRefreshing}
          busyLabel={t("common.sending")}
          onClick={onRefresh}
        >
          {t("common.refresh")}
        </Button>
      ) : null}
    </div>
  );
}
