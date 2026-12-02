import { type ReactNode, useSyncExternalStore } from "react";
import "./inline-meta.css";

type MetaCell = { id: string; column: { id: string } };

const listeners = new Set<() => void>();
let width = Number.POSITIVE_INFINITY;
let observer: ResizeObserver | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!observer && typeof ResizeObserver !== "undefined") {
    const container = document.querySelector(".app");
    if (container) {
      observer = new ResizeObserver((entries) => {
        const nextWidth = entries[0]?.contentRect.width;
        if (nextWidth && nextWidth !== width) {
          width = nextWidth;
          for (const notify of listeners) notify();
        }
      });
      observer.observe(container);
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      observer?.disconnect();
      observer = undefined;
      width = Number.POSITIVE_INFINITY;
    }
  };
}

function getWidth() {
  return width;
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
  const containerWidth = useSyncExternalStore(subscribe, getWidth, () => Number.POSITIVE_INFINITY);
  return cells.map((cell) => {
    const cls = classFor(cell.column.id);
    const priority = cls?.includes("col-p-low") ? "low" : cls?.includes("col-p-med") ? "med" : null;
    if (!priority || containerWidth <= 767 || containerWidth > (priority === "low" ? 1279 : 1023)) {
      return null;
    }
    return (
      <div className="tbl-meta-inline sm mu" data-priority={priority} key={cell.id}>
        {labelFor(cell.column.id)}: {render(cell)}
      </div>
    );
  });
}
