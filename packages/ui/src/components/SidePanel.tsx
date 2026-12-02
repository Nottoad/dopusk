import { Dialog } from "@base-ui/react/dialog";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { XIcon } from "./Icons";

export interface SidePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  subtitle?: ReactNode;
  closeLabel: string;
  pad?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  headerExtra?: ReactNode;
  popupClassName?: string;
  backdropClassName?: string;
  headerClassName?: string;
  handleWrapClassName?: string;
  handleBarClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  headerExtraClassName?: string;
}

export function SidePanel({
  open,
  onOpenChange,
  title,
  subtitle,
  closeLabel,
  pad = true,
  children,
  footer,
  headerExtra,
  popupClassName,
  backdropClassName,
  headerClassName,
  handleWrapClassName,
  handleBarClassName,
  bodyClassName,
  footerClassName,
  headerExtraClassName,
}: SidePanelProps) {
  const touchStartYRef = useRef<number | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setPortalContainer(document.querySelector<HTMLElement>(".app"));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={false} disablePointerDismissal>
      <Dialog.Portal container={portalContainer ?? undefined}>
        <div
          className={backdropClassName ?? "pnl-backdrop"}
          aria-hidden="true"
          onClick={() => onOpenChange(false)}
        />
        <Dialog.Popup
          ref={popupRef}
          initialFocus={popupRef}
          className={popupClassName ?? "pnl"}
          onTouchStart={(e) => {
            touchStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchEnd={(e) => {
            const startY = touchStartYRef.current;
            touchStartYRef.current = null;
            const endY = e.changedTouches[0]?.clientY;
            if (startY !== null && endY !== undefined && endY - startY > 72) {
              onOpenChange(false);
            }
          }}
        >
          <div>
            <div className={handleWrapClassName ?? "pnl-handle-wrap"} aria-hidden="true">
              <span className={handleBarClassName ?? "pnl-handle"} />
            </div>
            <div className={headerClassName ?? "pnl-h"}>
              <div className="pnl-h-txt">
                <Dialog.Title className="pnl-title cut">{title}</Dialog.Title>
                {subtitle ? <div className="pnl-sub">{subtitle}</div> : null}
              </div>
              <Dialog.Close
                aria-label={closeLabel}
                render={<Button variant="tertiary" size="sm" iconOnly />}
              >
                <XIcon />
              </Dialog.Close>
            </div>
            {headerExtra ? (
              <div className={headerExtraClassName ?? "pnl-extra"}>{headerExtra}</div>
            ) : null}
          </div>

          <div className={bodyClassName ?? (pad ? "pnl-b" : "pnl-b flush")}>{children}</div>

          {footer ? <div className={footerClassName ?? "pnl-f"}>{footer}</div> : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
