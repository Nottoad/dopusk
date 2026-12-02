import { Fragment, type ReactNode } from "react";

export function TableMeta({
  low = [],
  med = [],
  lowFirst = false,
}: {
  low?: ReactNode[];
  med?: ReactNode[];
  lowFirst?: boolean;
}) {
  const line = (items: ReactNode[], className: string) => (
    <div className={`tbl-meta ${className}`}>
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 ? " · " : null}
          {item}
        </Fragment>
      ))}
    </div>
  );
  if (low.length === 0 && med.length === 0) return null;
  if (med.length === 0) return line(low, "tbl-meta-low tbl-meta-med");
  return (
    <>
      {low.length ? line(low, "tbl-meta-low") : null}
      {line(lowFirst ? [...low, ...med] : [...med, ...low], "tbl-meta-med")}
    </>
  );
}
