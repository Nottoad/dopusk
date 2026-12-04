import type { TelemetryStatus } from "@dopusk/contract";
import { formatDateTime } from "@dopusk/i18n";
import {
  Button,
  Checkbox,
  Panel,
  PanelBody,
  PanelHeader,
  SettingRow,
  SlideDrawer,
} from "@dopusk/ui";
import { useState } from "react";
import { useI18n } from "../../lib/i18n";

interface UsageStatisticsPanelProps {
  telemetry: TelemetryStatus;
  enabled: boolean;
  modified: boolean;
  onChange: (enabled: boolean) => void;
}

interface UsageReportDrawerProps {
  open: boolean;
  onClose: () => void;
  body: string;
  last?: boolean;
  sampleId?: boolean;
}

export function UsageReportDrawer({ open, onClose, body, last, sampleId }: UsageReportDrawerProps) {
  const { t } = useI18n();
  return (
    <SlideDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t(last ? "settings.telemetry.lastReport" : "settings.telemetry.preview")}
      closeLabel={t("common.close")}
    >
      <div className="pad">
        {sampleId ? <p className="sm mu">{t("settings.telemetry.sampleId")}</p> : null}
        <pre className="sunk pad mono" style={{ overflowX: "auto" }}>
          {body}
        </pre>
      </div>
    </SlideDrawer>
  );
}

export function UsageStatisticsPanel({
  telemetry,
  enabled,
  modified,
  onChange,
}: UsageStatisticsPanelProps) {
  const { t, locale } = useI18n();
  const [report, setReport] = useState<"preview" | "last" | null>(null);
  const locked = telemetry.reason === "stand" || telemetry.reason === "config";
  const title = t("settings.telemetry.title");
  const lastOutcome = telemetry.lastOutcome;
  const lastAttemptOn = telemetry.lastAttemptOn;

  return (
    <Panel>
      <PanelHeader title={title} />
      <PanelBody>
        <SettingRow
          label={title}
          description={t("settings.telemetry.description")}
          modified={modified}
        >
          <Checkbox
            label={t("settings.telemetry.checkbox")}
            checked={!locked && enabled}
            disabled={locked}
            onCheckedChange={onChange}
          />
        </SettingRow>
        {locked ? (
          <p className="sm mu">
            {t(
              telemetry.reason === "stand"
                ? "settings.telemetry.stand"
                : "settings.telemetry.config",
            )}
          </p>
        ) : null}
        <p className="sm mu">{t("settings.telemetry.receiver", { url: telemetry.receiver })}</p>
        {telemetry.status === "notice" && telemetry.firstSendOn ? (
          <p className="sm mu">
            {t("settings.telemetry.first", { date: formatDateTime(telemetry.firstSendOn, locale) })}
          </p>
        ) : null}
        {lastOutcome && lastAttemptOn ? (
          <p className="sm mu">
            {t("settings.telemetry.lastAttempt", {
              date: formatDateTime(lastAttemptOn, locale),
              outcome: t(`settings.telemetry.outcome.${lastOutcome}`),
            })}
          </p>
        ) : null}
        <div className="acts">
          <Button type="button" variant="tertiary" size="sm" onClick={() => setReport("preview")}>
            {t("settings.telemetry.preview")}
          </Button>
          {telemetry.lastPayload ? (
            <Button type="button" variant="tertiary" size="sm" onClick={() => setReport("last")}>
              {t("settings.telemetry.lastReport")}
            </Button>
          ) : null}
        </div>
      </PanelBody>

      <UsageReportDrawer
        open={report !== null}
        onClose={() => setReport(null)}
        last={report === "last"}
        sampleId={report === "preview" && telemetry.previewUsesSampleId}
        body={
          report === "last"
            ? (telemetry.lastPayload ?? "")
            : JSON.stringify(telemetry.preview, null, 2)
        }
      />
    </Panel>
  );
}
