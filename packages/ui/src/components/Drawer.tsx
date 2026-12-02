import { Dialog } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { XIcon } from "./Icons";

export interface SlideDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  closeLabel: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function SlideDrawer({
  open,
  onOpenChange,
  title,
  closeLabel,
  children,
  footer,
}: SlideDrawerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="drawer-backdrop" />
        <Dialog.Popup className="drawer-popup">
          <div className="drawer-head">
            <Dialog.Title className="h2">{title}</Dialog.Title>
            <Dialog.Close
              aria-label={closeLabel}
              render={<Button variant="tertiary" size="md" iconOnly />}
            >
              <XIcon />
            </Dialog.Close>
          </div>
          <div className="side-nav">{children}</div>
          {footer ? <div className="drawer-foot">{footer}</div> : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface SearchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}

export function SearchModal({ open, onOpenChange, title, children }: SearchModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="drawer-backdrop" />
        <Dialog.Popup className="search-modal-popup" aria-label={title}>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
