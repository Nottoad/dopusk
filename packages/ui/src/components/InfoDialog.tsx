import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useRef } from "react";
import { Button } from "./Button";

export interface InfoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  closeLabel: string;
  error?: string;
}

export function InfoDialog({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  error,
}: InfoDialogProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="dialog-backdrop" />
        <AlertDialog.Popup className="dialog-popup" initialFocus={closeRef}>
          <AlertDialog.Title className="dialog-title">{title}</AlertDialog.Title>
          <AlertDialog.Description className="dialog-desc">{description}</AlertDialog.Description>
          {error ? <p className="hint err-tx">{error}</p> : null}
          <div className="dialog-actions">
            <AlertDialog.Close ref={closeRef} render={<Button variant="secondary" size="md" />}>
              {closeLabel}
            </AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
