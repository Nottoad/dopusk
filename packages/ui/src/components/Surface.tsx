import type { CSSProperties, ReactNode } from "react";

export interface SummarySegment {
  tone: "ink" | "now" | "now-o" | "warn" | "err" | "neutral";
  value: number;
  label: string;
}

export interface SummaryProps {
  figure: string | number;
  unit: string;
  tone?: "default" | "now" | "warn" | "err";
  segments?: readonly SummarySegment[];
  ariaLabel?: string;
}

export function Summary({ figure, unit, tone = "default", segments, ariaLabel }: SummaryProps) {
  const numClass = tone === "default" ? "sum-n" : `sum-n ${tone}`;

  return (
    <section className="summary" aria-label={ariaLabel}>
      <div className="sum-top">
        <span className={numClass}>{figure}</span>
        <span className="sum-u">{unit}</span>
      </div>
      {segments && segments.length > 0 ? (
        <>
          <div className="sbar" aria-hidden="true">
            {segments.map((seg, idx) => (
              <i
                key={idx}
                className={seg.tone === "neutral" ? undefined : seg.tone}
                style={{ "--summary-segment": seg.value } as CSSProperties}
              />
            ))}
          </div>
          <div className="sleg">
            {segments.map((seg, idx) => (
              <span key={idx}>
                <i className={seg.tone === "neutral" ? "sdot" : `sdot ${seg.tone}`} />
                <b>{seg.value}</b> {seg.label}
              </span>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

export interface PageHeadProps {
  crumbs?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  who?: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
}

export function PageHead({ crumbs, title, lead, who, summary, actions, tabs }: PageHeadProps) {
  return (
    <header className="page-head">
      <div className="ph-main">
        <div className="ph-text">
          {crumbs ? <div className="crumbs">{crumbs}</div> : null}
          <h1 className="h1">{title}</h1>
          {lead ? <p className="lead">{lead}</p> : null}
          {who ? <div className="who">{who}</div> : null}
        </div>
        {summary ?? null}
        {actions ? <div className="ph-acts">{actions}</div> : null}
      </div>
      {tabs ? <div className="ph-tabs">{tabs}</div> : null}
    </header>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={className ? `panel ${className}` : "panel"}>{children}</section>;
}

export interface PanelHeaderProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  tools?: boolean;
  children?: ReactNode;
}

export function PanelHeader({
  title,
  subtitle,
  actions,
  tools = false,
  children,
}: PanelHeaderProps) {
  return (
    <div className={tools ? "panel-h tools" : "panel-h"}>
      {children ?? (
        <>
          {title ? <h2 className="h2">{title}</h2> : null}
          {subtitle ? <span className="mu">{subtitle}</span> : null}
          <span className="sp" />
          {actions ?? null}
        </>
      )}
    </div>
  );
}

export function PanelBody({
  children,
  pad = false,
  clip = false,
  className,
}: {
  children: ReactNode;
  pad?: boolean;
  clip?: boolean;
  className?: string;
}) {
  const classes = ["panel-b", pad ? "pad" : "", clip ? "clip" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return <div className={classes}>{children}</div>;
}

export function PanelFooter({
  count,
  note,
  actions,
  children,
}: {
  count?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  if (children) {
    return <div className="panel-f">{children}</div>;
  }
  if (count !== undefined || actions !== undefined) {
    return (
      <div className="panel-f ctl">
        <div className="pf-txt">
          {count !== undefined ? <span>{count}</span> : null}
          {note ? <span>{note}</span> : null}
        </div>
        {actions ?? null}
      </div>
    );
  }
  return <p className="panel-f">{note}</p>;
}

export function GroupHeader({
  title,
  count,
  note,
  first = false,
}: {
  title: string;
  count?: number;
  note?: string;
  first?: boolean;
}) {
  return (
    <div className={first ? "grp first" : "grp"}>
      <b>{title}</b>
      {count !== undefined ? <span className="gc">{count}</span> : null}
      <span className="sp" />
      {note ? <span className="gn">{note}</span> : null}
    </div>
  );
}

export interface TermBarProps {
  dateLabel: string;
  remainingLabel: string;
  ratio: number;
  tone?: "default" | "warn" | "err";
}

export function TermBar({ dateLabel, remainingLabel, ratio, tone = "default" }: TermBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  const tbarClass = tone === "default" ? "tbar" : `tbar ${tone}`;

  return (
    <div className="term">
      <div className="term-b">
        <span className="mono">{dateLabel}</span>
        <span className={tbarClass} aria-hidden="true">
          <i style={{ "--term-progress": `${pct}%` } as CSSProperties} />
        </span>
      </div>
      <span className="sm mu">{remainingLabel}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={className ? `sk ${className}` : "sk"} aria-hidden="true" />;
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="sk-rows" aria-busy="true">
      {Array.from({ length: rows }, (_, idx) => (
        <div key={idx} className="li">
          <Skeleton className="size-ui-32" />
          <div className="col flex-fill gap-ui-4">
            <Skeleton className={idx % 2 === 0 ? "w-9/20" : "w-3/5"} />
            <Skeleton className="w-3/10" />
          </div>
          <Skeleton className="w-ui-80" />
        </div>
      ))}
    </div>
  );
}

export interface BannerProps {
  tone: "warn" | "err";
  children: ReactNode;
  action?: ReactNode;
}

export function Banner({ tone, children, action }: BannerProps) {
  return (
    <div className={`ban ${tone}`} role={tone === "err" ? "alert" : "status"}>
      <span className="ban-tx">{children}</span>
      {action ? <span>{action}</span> : null}
    </div>
  );
}
