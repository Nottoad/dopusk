import type { PersonDirectoryItem, UpdatePersonBody } from "@dopusk/contract";
import { Button, FormDialog, TextField, useToast } from "@dopusk/ui";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { getErrorDisplay } from "../../../lib/errors";
import { useI18n } from "../../../lib/i18n";
import { meKeys, peopleKeys, updatePersonMutationOptions } from "../../../services";

export interface EditPersonDialogProps {
  open: boolean;
  person: PersonDirectoryItem;
  isOwnPage: boolean;
  onOpenChange: (open: boolean) => void;
}

type EditPersonField = "fullName" | "title" | "team";

const FIELD_INPUT_IDS: Record<EditPersonField, string> = {
  fullName: "edit-person-full-name",
  title: "edit-person-title",
  team: "edit-person-team",
};

export function EditPersonDialog({ open, person, isOwnPage, onOpenChange }: EditPersonDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const updateMutation = useMutation(updatePersonMutationOptions());

  const [serverError, setServerError] = useState<string | null>(null);
  const [serverFieldErrors, setServerFieldErrors] = useState<
    Partial<Record<EditPersonField, string>>
  >({});

  const initialValues = useMemo(
    () => ({
      fullName: person.fullName,
      title: person.title ?? "",
      team: person.team ?? "",
    }),
    [person.fullName, person.title, person.team],
  );

  const formSchema = useMemo(
    () =>
      z.object({
        fullName: z.string().refine((val) => val.trim().length > 0, {
          message: t("people.admin.edit.fullNameRequired"),
        }),
        title: z.string(),
        team: z.string(),
      }),
    [t],
  );

  const focusFirstInvalid = (fields: Partial<Record<EditPersonField, string>>) => {
    const firstField = (["fullName", "title", "team"] as const).find((name) =>
      Boolean(fields[name]),
    );
    if (!firstField) return;
    window.setTimeout(() => {
      document.getElementById(FIELD_INPUT_IDS[firstField])?.focus();
    }, 0);
  };

  const form = useForm({
    defaultValues: initialValues,
    validators: {
      onSubmit: ({ value }) => {
        const parsed = formSchema.safeParse(value);
        if (parsed.success) return undefined;
        const fields: Partial<Record<EditPersonField, string>> = {};
        for (const issue of parsed.error.issues) {
          const path = issue.path[0];
          if ((path === "fullName" || path === "title" || path === "team") && !fields[path]) {
            fields[path] = issue.message;
          }
        }
        focusFirstInvalid(fields);
        return { fields };
      },
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      setServerFieldErrors({});

      const trimmedFullName = value.fullName.trim();
      const trimmedTitle = value.title.trim();
      const trimmedTeam = value.team.trim();

      const body: UpdatePersonBody = {};
      if (trimmedFullName !== initialValues.fullName.trim()) {
        body.fullName = trimmedFullName;
      }
      if (trimmedTitle !== initialValues.title.trim()) {
        body.title = trimmedTitle.length > 0 ? trimmedTitle : null;
      }
      if (trimmedTeam !== initialValues.team.trim()) {
        body.team = trimmedTeam.length > 0 ? trimmedTeam : null;
      }

      if (Object.keys(body).length === 0) {
        onOpenChange(false);
        return;
      }

      try {
        const updated = await updateMutation.mutateAsync({
          id: person.id,
          body,
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: peopleKeys.all }),
          ...(isOwnPage ? [queryClient.invalidateQueries({ queryKey: meKeys.all })] : []),
        ]);
        onOpenChange(false);
        toast.showSuccess(t("people.admin.edit.toast", { person: updated.fullName }));
      } catch (err) {
        const display = getErrorDisplay(err, locale);
        const mappedFields: Partial<Record<EditPersonField, string>> = {};
        for (const [path, message] of Object.entries(display.fieldErrors)) {
          if (path === "fullName" || path === "title" || path === "team") {
            mappedFields[path] = message;
          }
        }
        if (Object.keys(mappedFields).length > 0) {
          setServerFieldErrors(mappedFields);
          focusFirstInvalid(mappedFields);
        } else {
          setServerError(display.description);
        }
      }
    },
  });

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      form.reset(initialValues);
      setServerError(null);
      setServerFieldErrors({});
    }
  }, [open, form, initialValues]);

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!updateMutation.isPending) {
          onOpenChange(next);
        }
      }}
      title={t("people.admin.edit.title")}
    >
      <form
        noValidate
        className="col"
        style={{ gap: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <form.Field name="fullName">
          {(field) => {
            const clientErr =
              field.state.meta.errors.length > 0 ? String(field.state.meta.errors[0]) : undefined;
            const fieldErr = serverFieldErrors.fullName ?? clientErr;
            return (
              <TextField
                id={FIELD_INPUT_IDS.fullName}
                name={field.name}
                label={t("people.admin.edit.fullNameLabel")}
                error={fieldErr}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  if (serverFieldErrors.fullName) {
                    setServerFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                  }
                  setServerError(null);
                  field.handleChange(e.target.value);
                }}
              />
            );
          }}
        </form.Field>

        <form.Field name="title">
          {(field) => {
            const clientErr =
              field.state.meta.errors.length > 0 ? String(field.state.meta.errors[0]) : undefined;
            const fieldErr = serverFieldErrors.title ?? clientErr;
            return (
              <TextField
                id={FIELD_INPUT_IDS.title}
                name={field.name}
                label={t("people.admin.edit.titleLabel")}
                error={fieldErr}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  if (serverFieldErrors.title) {
                    setServerFieldErrors((prev) => ({ ...prev, title: undefined }));
                  }
                  setServerError(null);
                  field.handleChange(e.target.value);
                }}
              />
            );
          }}
        </form.Field>

        <form.Field name="team">
          {(field) => {
            const clientErr =
              field.state.meta.errors.length > 0 ? String(field.state.meta.errors[0]) : undefined;
            const fieldErr = serverFieldErrors.team ?? clientErr;
            return (
              <TextField
                id={FIELD_INPUT_IDS.team}
                name={field.name}
                label={t("people.admin.edit.teamLabel")}
                error={fieldErr}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  if (serverFieldErrors.team) {
                    setServerFieldErrors((prev) => ({ ...prev, team: undefined }));
                  }
                  setServerError(null);
                  field.handleChange(e.target.value);
                }}
              />
            );
          }}
        </form.Field>

        {serverError ? (
          <p className="hint err-tx" role="alert">
            {serverError}
          </p>
        ) : null}

        <div className="dialog-actions">
          <Button
            variant="secondary"
            size="md"
            disabled={updateMutation.isPending}
            onClick={() => onOpenChange(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            busy={updateMutation.isPending}
            busyLabel={t("people.admin.edit.busy")}
          >
            {t("common.save")}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
