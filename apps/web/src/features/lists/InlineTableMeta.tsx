import { type ReactNode, useSyncExternalStore } from "react";
import "./inline-meta.css";

type MetaCell = { id: string; column: { id: string } };

const listeners = new Set<() => void>();
let visibility = 0;
let observer: ResizeObserver | undefined;
let scheduledFrame: number | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!observer && typeof ResizeObserver !== "undefined") {
    const container = document.querySelector(".app");
    if (container) {
      observer = new ResizeObserver((entries) => {
        const nextWidth = entries[0]?.contentRect.width;
        if (!nextWidth) return;
        const nextVisibility =
          nextWidth <= 767 ? 0 : nextWidth <= 1023 ? 2 : nextWidth <= 1279 ? 1 : 0;
        if (scheduledFrame !== undefined) cancelAnimationFrame(scheduledFrame);
        scheduledFrame = requestAnimationFrame(() => {
          scheduledFrame = undefined;
          if (nextVisibility === visibility) return;
          visibility = nextVisibility;
          for (const notify of listeners) notify();
        });
      });
      observer.observe(container);
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      observer?.disconnect();
      observer = undefined;
      if (scheduledFrame !== undefined) cancelAnimationFrame(scheduledFrame);
      scheduledFrame = undefined;
      visibility = 0;
    }
  };
}

function getVisibility() {
  return visibility;
}

export function InlineTableMeta<TCell extends MetaCell>({
  cells,
  classFor,
  labelFor,
  render,
}: {
  cells: readonly TCell[];
  classFor: (id: string) => string | undefined;
  labelFor: (id: string) => string | undefined;
  render: (cell: TCell) => ReactNode;
}) {
  const visiblePriorities = useSyncExternalStore(subscribe, getVisibility, () => 0);
  return cells.map((cell) => {
    const cls = classFor(cell.column.id);
    const priority = cls?.includes("col-p-low") ? "low" : cls?.includes("col-p-med") ? "med" : null;
    if (!priority || visiblePriorities === 0 || (priority === "med" && visiblePriorities < 2))
      return null;
    return (
      <div className="tbl-meta-inline sm mu" data-priority={priority} key={cell.id}>
        {labelFor(cell.column.id)}: {render(cell)}
      </div>
    );
  });
}
