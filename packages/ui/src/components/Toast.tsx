import { Toast as BaseToast } from "@base-ui/react/toast";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { StatusIcon, XIcon } from "./Icons";

export interface ToastActionLink {
  label: string;
  onClick: () => void;
}

export interface ToastData {
  tone?: "success" | "conflict";
  action?: ToastActionLink;
}

export function ToastProvider({
  children,
  closeLabel,
}: {
  children: ReactNode;
  closeLabel: string;
}) {
  return (
    <BaseToast.Provider timeout={5000} limit={3}>
      {children}
      <ToastViewport closeLabel={closeLabel} />
    </BaseToast.Provider>
  );
}

function ToastViewport({ closeLabel }: { closeLabel: string }) {
  const { toasts } = BaseToast.useToastManager<ToastData>();

  return (
    <BaseToast.Portal>
      <BaseToast.Viewport className="toast-viewport">
        {toasts.map((toast) => {
          const isConflict = toast.data?.tone === "conflict";
          return (
            <BaseToast.Root key={toast.id} toast={toast} className="toast-root">
              <BaseToast.Content className="toast-content">
                <span className={isConflict ? "toast-warn" : "toast-ok"}>
                  <StatusIcon kind={isConflict ? "clock" : "check"} size={16} />
                </span>
                <BaseToast.Title className="toast-title">{toast.title}</BaseToast.Title>
                {toast.data?.action ? (
                  <BaseToast.Action
                    render={
                      <Button variant="tertiary" size="sm" onClick={toast.data.action.onClick} />
                    }
                  >
                    {toast.data.action.label}
                  </BaseToast.Action>
                ) : null}
                <BaseToast.Close
                  aria-label={closeLabel}
                  render={<Button variant="tertiary" size="sm" iconOnly />}
                >
                  <XIcon />
                </BaseToast.Close>
              </BaseToast.Content>
            </BaseToast.Root>
          );
        })}
      </BaseToast.Viewport>
    </BaseToast.Portal>
  );
}

export function useToast() {
  const manager = BaseToast.useToastManager<ToastData>();

  return {
    showSuccess: (title: string, action?: ToastActionLink) =>
      manager.add({
        title,
        timeout: 5000,
        data: { tone: "success", action },
      }),
    showConflict: (title: string, action?: ToastActionLink) =>
      manager.add({
        title,
        timeout: 0,
        data: { tone: "conflict", action },
      }),
  };
}
