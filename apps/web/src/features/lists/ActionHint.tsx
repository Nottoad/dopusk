import { useId, useState } from "react";
import "./action-hint.css";

export function ActionHint({ text, align = "start" }: { text: string; align?: "start" | "end" }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="action-hint" data-open={open} data-align={align}>
      <button
        type="button"
        title={text}
        aria-label={text}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onBlur={() => setOpen(false)}
      >
        <span aria-hidden="true">ⓘ</span>
      </button>
      <span className="action-hint-popup" id={id} role="tooltip">
        {text}
      </span>
    </span>
  );
}
