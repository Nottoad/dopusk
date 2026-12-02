import type { PersonGrant } from "@dopusk/contract";
import { ConfirmDialog, TextField, useToast } from "@dopusk/ui";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { getErrorDisplay } from "../../../lib/errors";
import { useI18n } from "../../../lib/i18n";
import { grantKeys, peopleKeys, revokeGrantMutationOptions } from "../../../services";

export interface RevokeGrantDialogProps {
  personName: string;
  grant: PersonGrant | null;
  onOpenChange: (open: boolean) => void;
}

export function RevokeGrantDialog({ personName, grant, onOpenChange }: RevokeGrantDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const revokeMutation = useMutation(revokeGrantMutationOptions());
  const [serverError, setServerError] = useState<string | null>(null);

  const formSchema = useMemo(
    () =>
      z.object({
        comment: z.string().refine((val) => val.trim().length > 0, {
          message: t("people.admin.revoke.commentRequired"),
        }),
      }),
    [t],
  );

  const form = useForm({
    defaultValues: {
      comment: "",
    },
    validators: {
      onSubmit: ({ value }) => {
        const parsed = formSchema.safeParse(value);
        if (parsed.success) return undefined;
        const issue = parsed.error.issues[0];
        return issue ? { fields: { comment: issue.message } } : undefined;
      },
    },
    onSubmit: async ({ value }) => {
      if (!grant) return;
      setServerError(null);
      try {
        await revokeMutation.mutateAsync({
          id: grant.id,
          body: { comment: value.comment.trim() },
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: peopleKeys.all }),
          queryClient.invalidateQueries({ queryKey: grantKeys.all }),
        ]);
        onOpenChange(false);
        toast.showSuccess(t("people.admin.revoke.toast", { resource: grant.entitlement.name }));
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
      title={t("people.admin.revoke.title", {
        resource: grant?.entitlement.name ?? "",
        person: personName,
      })}
      description={t("people.admin.revoke.description", {
        system: grant?.entitlement.system.name ?? "",
      })}
      confirmLabel={t("people.admin.revoke.confirm")}
      cancelLabel={t("common.keep")}
      intent="destructive"
      busy={revokeMutation.isPending}
      busyLabel={t("people.admin.revoke.busy")}
      error={serverError ?? undefined}
      onConfirm={() => {
        void form.handleSubmit();
      }}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field name="comment">
          {(field) => {
            const fieldErr =
              field.state.meta.errors.length > 0 ? String(field.state.meta.errors[0]) : undefined;
            return (
              <TextField
                id="admin-revoke-comment"
                label={t("people.admin.revoke.commentLabel")}
                placeholder={t("people.admin.revoke.commentPlaceholder")}
                hint={t("people.admin.revoke.commentHint")}
                error={fieldErr}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            );
          }}
        </form.Field>
      </form>
    </ConfirmDialog>
  );
}
