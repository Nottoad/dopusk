import type { ReactNode } from "react";

export type ActivityMarkerTone = "human" | "system" | "error";

export interface ActivityLogEntry {
  id: string;
  timeLabel?: string;
  marker: ActivityMarkerTone;
  title: ReactNode;
  subtitle?: ReactNode;
  highlight?: boolean;
}

export interface ActivityLogProps {
  entries: readonly ActivityLogEntry[];
  narrow?: boolean;
}

const MARKER_CLASS: Record<ActivityMarkerTone, string | undefined> = {
  human: "h",
  system: undefined,
  error: "e",
};

export function ActivityLog({ entries, narrow = false }: ActivityLogProps) {
  return (
    <div style={{ paddingTop: 4, paddingBottom: 4 }}>
      {entries.map((entry) => (
        <div
          key={entry.id}
          className={[narrow ? "jr n" : "jr", entry.highlight ? "bg-accsoft" : ""]
            .filter(Boolean)
            .join(" ")}
        >
          {!narrow ? <span className="tm">{entry.timeLabel ?? ""}</span> : null}
          <span className="mk" aria-hidden="true">
            <i className={MARKER_CLASS[entry.marker]} />
          </span>
          <div className="tx" style={{ gap: 4 }}>
            <div>{entry.title}</div>
            {entry.subtitle || (entry.timeLabel && narrow) ? (
              <div className="sm mu">
                {entry.subtitle}
                {entry.timeLabel ? (
                  <span className={narrow ? "mono" : "m-inline mono"}>
                    {entry.subtitle ? " · " : ""}
                    {entry.timeLabel}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
