import type { ReactNode } from "react";
import { StatusIcon } from "./Icons";

export type TagTone = "default" | "now" | "warn" | "err";

const TAG_CLASS: Record<TagTone, string> = {
  default: "tag",
  now: "tag now",
  warn: "tag warn",
  err: "tag err",
};

export function Tag({ tone = "default", children }: { tone?: TagTone; children: ReactNode }) {
  return (
    <span className={TAG_CLASS[tone]} title={typeof children === "string" ? children : undefined}>
      {children}
    </span>
  );
}

export type StatusTone = "default" | "now" | "warn" | "err" | "muted";
export type StatusShape = "check" | "clock" | "progress" | "cross" | "circle";

const STATUS_CLASS: Record<StatusTone, string> = {
  default: "st",
  now: "st now",
  warn: "st warn",
  err: "st err",
  muted: "st mu",
};

export interface StatusBadgeProps {
  label: string;
  reason?: string;
  tone?: StatusTone;
  shape?: StatusShape;
}

export function StatusBadge({
  label,
  reason,
  tone = "default",
  shape = "circle",
}: StatusBadgeProps) {
  const badge = (
    <span className={STATUS_CLASS[tone]}>
      <StatusIcon kind={shape} />
      <span>{label}</span>
    </span>
  );

  return reason ? (
    <span className="st-detail">
      {badge}
      <span className="st-reason">{reason}</span>
    </span>
  ) : (
    badge
  );
}

export function CountBadge({ count, tone = "me" }: { count: number; tone?: "me" | "warn" }) {
  return <span className={tone === "warn" ? "cnt warn" : "cnt me"}>{count}</span>;
}

export interface ApprovalCircle {
  initials?: string;
  approved: boolean;
}

export function TwoApprovals({
  steps,
  ariaLabel,
}: {
  steps: [ApprovalCircle, ApprovalCircle];
  ariaLabel: string;
}) {
  return (
    <span className="ap2" role="img" aria-label={ariaLabel}>
      {steps.map((step, idx) => (
        <i key={idx} className={step.approved ? "d" : undefined}>
          {step.initials ?? ""}
        </i>
      ))}
    </span>
  );
}
