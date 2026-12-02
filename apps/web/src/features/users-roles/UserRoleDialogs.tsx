import { type AdminUser, unbanUserBodySchema } from "@dopusk/contract";
import { ConfirmDialog, TextField, useToast } from "@dopusk/ui";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { z } from "zod";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  adminKeys,
  banUserMutationOptions,
  grantAdminMutationOptions,
  meKeys,
  revokeAdminMutationOptions,
  unbanUserMutationOptions,
} from "../../services";

const banReasonFormSchema = z.object({
  reason: z.string().trim().min(1),
});

export interface UserDialogProps {
  user: AdminUser | null;
  onOpenChange: (open: boolean) => void;
}

export interface RoleDialogProps extends UserDialogProps {
  onChanged?: (user: AdminUser) => void;
}

export function GrantAdminDialog({ user, onOpenChange, onChanged }: RoleDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const mutation = useMutation(grantAdminMutationOptions());
  const [serverError, setServerError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!user) {
      setServerError(undefined);
    }
  }, [user]);

  const handleConfirm = () => {
    if (!user) return;
    setServerError(undefined);
    mutation.mutate(user.id, {
      onSuccess: (updated) => {
        void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
        void queryClient.invalidateQueries({ queryKey: meKeys.all });
        onOpenChange(false);
        onChanged?.(updated);
        toast.showSuccess(t("users.toast.madeAdmin", { name: updated.name }));
      },
      onError: (err) => {
        setServerError(getErrorDisplay(err, locale).description);
        if (err instanceof ApiError && (err.is("forbidden") || err.is("conflict"))) {
          void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
          void queryClient.invalidateQueries({ queryKey: meKeys.all });
        }
      },
    });
  };

  return (
    <ConfirmDialog
      open={Boolean(user)}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onOpenChange(false);
      }}
      title={user ? t("users.grant.title", { name: user.name }) : ""}
      description={t("users.grant.body")}
      confirmLabel={t("users.action.makeAdmin")}
      cancelLabel={t("common.back")}
      intent="default"
      busy={mutation.isPending}
      busyLabel={t("common.sending")}
      error={serverError}
      onConfirm={handleConfirm}
    >
      {user ? (
        <div className="sunk col" style={{ padding: 12, gap: 4 }}>
          <span className="b cut" title={user.name}>
            {user.name}
          </span>
          <span className="sm mu cut" title={user.email}>
            {user.email}
          </span>
        </div>
      ) : null}
    </ConfirmDialog>
  );
}

export function RevokeAdminDialog({ user, onOpenChange, onChanged }: RoleDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const mutation = useMutation(revokeAdminMutationOptions());
  const [serverError, setServerError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!user) {
      setServerError(undefined);
    }
  }, [user]);

  const handleConfirm = () => {
    if (!user) return;
    setServerError(undefined);
    mutation.mutate(user.id, {
      onSuccess: (updated) => {
        void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
        void queryClient.invalidateQueries({ queryKey: meKeys.all });
        onOpenChange(false);
        onChanged?.(updated);
        toast.showSuccess(t("users.toast.removedAdmin", { name: updated.name }));
      },
      onError: (err) => {
        setServerError(getErrorDisplay(err, locale).description);
        if (err instanceof ApiError && (err.is("forbidden") || err.is("conflict"))) {
          void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
          void queryClient.invalidateQueries({ queryKey: meKeys.all });
        }
      },
    });
  };

  return (
    <ConfirmDialog
      open={Boolean(user)}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onOpenChange(false);
      }}
      title={user ? t("users.revoke.title", { name: user.name }) : ""}
      description={t("users.revoke.body")}
      confirmLabel={t("users.action.removeRole")}
      cancelLabel={t("common.keep")}
      intent="destructive"
      busy={mutation.isPending}
      busyLabel={t("common.sending")}
      error={serverError}
      onConfirm={handleConfirm}
    />
  );
}

export function BanUserDialog({ user, onOpenChange }: UserDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const mutation = useMutation(banUserMutationOptions());
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const [reasonFieldError, setReasonFieldError] = useState<string | undefined>(undefined);

  const focusReasonInput = () => {
    document.getElementById("ban-reason")?.focus();
  };

  const form = useForm({
    defaultValues: {
      reason: "",
    },
    onSubmit: ({ value }) => {
      if (!user) return;
      const parsed = banReasonFormSchema.safeParse(value);
      if (!parsed.success) {
        setReasonFieldError(t("users.ban.reasonRequired"));
        focusReasonInput();
        return;
      }

      setReasonFieldError(undefined);
      setServerError(undefined);
      mutation.mutate(
        { id: user.id, body: { reason: parsed.data.reason } },
        {
          onSuccess: (updated) => {
            void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
            void queryClient.invalidateQueries({ queryKey: adminKeys.userSessions(user.id) });
            form.reset();
            onOpenChange(false);
            toast.showSuccess(t("users.toast.blocked", { name: updated.name }));
          },
          onError: (err) => {
            const display = getErrorDisplay(err, locale);
            if (display.fieldErrors.reason) {
              setReasonFieldError(display.fieldErrors.reason);
              focusReasonInput();
            } else {
              setServerError(display.description);
            }
            if (err instanceof ApiError && (err.is("forbidden") || err.is("conflict"))) {
              void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
              void queryClient.invalidateQueries({ queryKey: meKeys.all });
            }
          },
        },
      );
    },
  });

  useEffect(() => {
    if (!user) {
      form.reset();
      setServerError(undefined);
      setReasonFieldError(undefined);
    }
  }, [user, form]);

  return (
    <ConfirmDialog
      open={Boolean(user)}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onOpenChange(false);
      }}
      title={user ? t("users.ban.title", { name: user.name }) : ""}
      description={user ? t("users.ban.body", { name: user.name }) : ""}
      confirmLabel={t("users.action.block")}
      cancelLabel={t("common.keep")}
      intent="destructive"
      busy={mutation.isPending}
      busyLabel={t("common.sending")}
      error={serverError}
      formId="ban-user-form"
    >
      <form
        id="ban-user-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field name="reason">
          {(field) => (
            <TextField
              id="ban-reason"
              name={field.name}
              label={t("users.ban.reasonLabel")}
              placeholder={t("users.ban.reasonPlaceholder")}
              hint={t("users.ban.reasonHint")}
              error={reasonFieldError}
              value={field.state.value}
              onBlur={() => {
                field.handleBlur();
                if (!banReasonFormSchema.safeParse({ reason: field.state.value }).success) {
                  setReasonFieldError(t("users.ban.reasonRequired"));
                } else {
                  setReasonFieldError(undefined);
                }
              }}
              onChange={(event) => {
                const next = event.target.value;
                field.handleChange(next);
                if (reasonFieldError && next.trim().length > 0) {
                  setReasonFieldError(undefined);
                }
              }}
            />
          )}
        </form.Field>
      </form>
    </ConfirmDialog>
  );
}

export function UnbanUserDialog({ user, onOpenChange }: UserDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const mutation = useMutation(unbanUserMutationOptions());
  const [serverError, setServerError] = useState<string | undefined>(undefined);

  const form = useForm({
    defaultValues: {
      reason: "",
    },
    onSubmit: ({ value }) => {
      if (!user) return;
      const trimmed = value.reason.trim();
      const parsed = unbanUserBodySchema.safeParse(trimmed.length > 0 ? { reason: trimmed } : {});
      if (!parsed.success) return;

      setServerError(undefined);
      mutation.mutate(
        { id: user.id, body: parsed.data },
        {
          onSuccess: (updated) => {
            void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
            form.reset();
            onOpenChange(false);
            toast.showSuccess(t("users.toast.unblocked", { name: updated.name }));
          },
          onError: (err) => {
            setServerError(getErrorDisplay(err, locale).description);
            if (err instanceof ApiError && (err.is("forbidden") || err.is("conflict"))) {
              void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
              void queryClient.invalidateQueries({ queryKey: meKeys.all });
            }
          },
        },
      );
    },
  });

  useEffect(() => {
    if (!user) {
      form.reset();
      setServerError(undefined);
    }
  }, [user, form]);

  return (
    <ConfirmDialog
      open={Boolean(user)}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onOpenChange(false);
      }}
      title={user ? t("users.unban.title", { name: user.name }) : ""}
      description={user ? t("users.unban.body", { name: user.name }) : ""}
      confirmLabel={t("users.action.unblock")}
      cancelLabel={t("common.back")}
      intent="default"
      busy={mutation.isPending}
      busyLabel={t("common.sending")}
      error={serverError}
      formId="unban-user-form"
    >
      <form
        id="unban-user-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field name="reason">
          {(field) => (
            <TextField
              id="unban-reason"
              name={field.name}
              label={t("users.unban.reasonLabel")}
              hint={t("users.unban.reasonHint")}
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.value)}
            />
          )}
        </form.Field>
      </form>
    </ConfirmDialog>
  );
}
