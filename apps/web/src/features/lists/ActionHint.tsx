import { type CSSProperties, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function ActionHint({ text, align = "start" }: { text: string; align?: "start" | "end" }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const open = !dismissed && (hovered || focused || pinned);

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      if (!trigger.current || !popup.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const bounds = popup.current.getBoundingClientRect();
      const left = align === "end" ? anchor.right - bounds.width : anchor.left;
      const top =
        anchor.bottom + bounds.height <= window.innerHeight
          ? anchor.bottom
          : anchor.top - bounds.height;
      setPosition({
        left: Math.max(0, Math.min(left, window.innerWidth - bounds.width)),
        top: Math.max(0, top),
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [align, open, text]);

  return (
    <span className="action-hint">
      <button
        ref={trigger}
        type="button"
        title={text}
        aria-label={text}
        aria-describedby={id}
        aria-expanded={open}
        onMouseEnter={() => {
          setDismissed(false);
          setHovered(true);
        }}
        onMouseLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node && popup.current?.contains(event.relatedTarget))
          ) {
            setHovered(false);
          }
        }}
        onFocus={() => {
          setDismissed(false);
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
          setPinned(false);
        }}
        onClick={() => {
          setDismissed(pinned);
          setPinned(!pinned);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setDismissed(true);
            setPinned(false);
          }
        }}
      >
        <span aria-hidden="true">ⓘ</span>
      </button>
      {createPortal(
        <span
          className="action-hint-popup"
          id={id}
          ref={popup}
          role="tooltip"
          hidden={!open}
          style={
            {
              "--hint-left": `${position.left}px`,
              "--hint-top": `${position.top}px`,
            } as CSSProperties
          }
          onMouseLeave={(event) => {
            if (
              !(
                event.relatedTarget instanceof Node &&
                trigger.current?.contains(event.relatedTarget)
              )
            ) {
              setHovered(false);
            }
          }}
        >
          {text}
        </span>,
        document.body,
      )}
    </span>
  );
}
