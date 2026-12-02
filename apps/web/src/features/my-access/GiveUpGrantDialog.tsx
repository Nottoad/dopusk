import type { MyGrant } from "@dopusk/contract";
import { ConfirmDialog, TextField, useToast } from "@dopusk/ui";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { grantKeys, revokeGrantMutationOptions } from "../../services";

export interface GiveUpGrantDialogProps {
  grant: MyGrant | null;
  onOpenChange: (open: boolean) => void;
}

export function GiveUpGrantDialog({ grant, onOpenChange }: GiveUpGrantDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const revokeMutation = useMutation(revokeGrantMutationOptions());
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      comment: "",
    },
    onSubmit: async ({ value }) => {
      if (!grant) return;
      setServerError(null);
      const trimmed = value.comment.trim();
      try {
        await revokeMutation.mutateAsync({
          id: grant.id,
          body: {
            giveUp: true,
            ...(trimmed.length > 0 ? { comment: trimmed } : {}),
          },
        });
        await queryClient.invalidateQueries({ queryKey: grantKeys.all });
        onOpenChange(false);
        toast.showSuccess(t("myAccess.giveUp.toast", { resource: grant.entitlement.name }));
      } catch (err) {
        setServerError(getErrorDisplay(err, locale).description);
      }
    },
  });

  useEffect(() => {
    if (grant) {
      form.reset({ comment: "" });
      setServerError(null);
    }
  }, [grant, form]);

  return (
    <ConfirmDialog
      open={Boolean(grant)}
      onOpenChange={(next) => {
        if (!revokeMutation.isPending) {
          onOpenChange(next);
        }
      }}
      title={t("myAccess.giveUp.title", { resource: grant?.entitlement.name ?? "" })}
      description={t("myAccess.giveUp.description", { system: grant?.system.name ?? "" })}
      confirmLabel={t("myAccess.giveUp.confirm")}
      cancelLabel={t("common.keep")}
      intent="destructive"
      busy={revokeMutation.isPending}
      busyLabel={t("myAccess.giveUp.busy")}
      error={serverError ?? undefined}
      onConfirm={() => {
        void form.handleSubmit();
      }}
    >
      <form.Field name="comment">
        {(field) => (
          <TextField
            id="give-up-comment"
            label={t("myAccess.giveUp.commentLabel")}
            hint={t("myAccess.giveUp.commentHint")}
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
          />
        )}
      </form.Field>
    </ConfirmDialog>
  );
}
