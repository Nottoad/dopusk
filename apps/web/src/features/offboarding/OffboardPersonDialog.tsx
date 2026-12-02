import type { PersonCard } from "@dopusk/contract";
import { selectPlural } from "@dopusk/i18n";
import { Button, FormDialog, TextField, useToast } from "@dopusk/ui";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { grantKeys, offboardPersonMutationOptions, peopleKeys, requestKeys } from "../../services";
import { computeOffboardingConsequences } from "./offboardingHelpers";

export interface OffboardPersonDialogProps {
  open: boolean;
  card: PersonCard;
  onOpenChange: (open: boolean) => void;
  onStarted: () => void;
}

export function OffboardPersonDialog({
  open,
  card,
  onOpenChange,
  onStarted,
}: OffboardPersonDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const offboardMutation = useMutation(offboardPersonMutationOptions());

  const [serverError, setServerError] = useState<string | null>(null);
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);

  const { person } = card;
  const consequences = useMemo(() => computeOffboardingConsequences(card), [card]);

  const formSchema = useMemo(
    () =>
      z.object({
        justification: z.string().refine((val) => val.trim().length > 0, {
          message: t("offboarding.dialog.reasonRequired"),
        }),
        confirmLogin: z.string().refine((val) => val === person.login, {
          message: t("offboarding.dialog.loginMismatch", { login: person.login }),
        }),
      }),
    [person.login, t],
  );

  const form = useForm({
    defaultValues: {
      justification: "",
      confirmLogin: "",
    },
    validators: {
      onSubmit: ({ value }) => {
        const parsed = formSchema.safeParse(value);
        if (parsed.success) return undefined;
        const fieldMap: Partial<Record<"justification" | "confirmLogin", string>> = {};
        for (const issue of parsed.error.issues) {
          const path = issue.path[0];
          if ((path === "justification" || path === "confirmLogin") && !fieldMap[path]) {
            fieldMap[path] = issue.message;
          }
        }
        return { fields: fieldMap };
      },
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      setDiscardPromptOpen(false);
      try {
        await offboardMutation.mutateAsync({
          id: person.id,
          body: { justification: value.justification.trim() },
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: peopleKeys.all }),
          queryClient.invalidateQueries({ queryKey: grantKeys.all }),
          queryClient.invalidateQueries({ queryKey: requestKeys.all }),
        ]);
        onOpenChange(false);
        toast.showSuccess(t("offboarding.toastStarted", { person: person.fullName }));
        onStarted();
      } catch (err) {
        setServerError(getErrorDisplay(err, locale).description);
      }
    },
  });

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      form.reset({ justification: "", confirmLogin: "" });
      setServerError(null);
      setDiscardPromptOpen(false);
    }
  }, [open, form]);

  const requestClose = () => {
    if (offboardMutation.isPending) return;
    const values = form.state.values;
    const isDirty = values.justification.trim().length > 0 || values.confirmLogin.length > 0;
    if (isDirty) {
      setDiscardPromptOpen(true);
      return;
    }
    onOpenChange(false);
  };

  const confirmForceClose = () => {
    setDiscardPromptOpen(false);
    form.reset({ justification: "", confirmLogin: "" });
    setServerError(null);
    onOpenChange(false);
  };

  const accountsLine =
    consequences.activeAccountsCount > 0
      ? selectPlural(consequences.activeAccountsCount, locale, {
          one: t("offboarding.dialog.accountsOne", {
            count: consequences.activeAccountsCount,
            systems: consequences.accountSystemsText,
          }),
          few: t("offboarding.dialog.accountsFew", {
            count: consequences.activeAccountsCount,
            systems: consequences.accountSystemsText,
          }),
          other: t("offboarding.dialog.accountsOther", {
            count: consequences.activeAccountsCount,
            systems: consequences.accountSystemsText,
          }),
        })
      : t("offboarding.dialog.noAccounts");

  const grantsLine =
    consequences.activeGrantsCount > 0
      ? selectPlural(consequences.activeGrantsCount, locale, {
          one: t("offboarding.dialog.grantsOne", {
            count: consequences.activeGrantsCount,
            systems: consequences.grantSystemsText,
          }),
          few: t("offboarding.dialog.grantsFew", {
            count: consequences.activeGrantsCount,
            systems: consequences.grantSystemsText,
          }),
          other: t("offboarding.dialog.grantsOther", {
            count: consequences.activeGrantsCount,
            systems: consequences.grantSystemsText,
          }),
        })
      : t("offboarding.dialog.noGrants");

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          onOpenChange(true);
        } else {
          requestClose();
        }
      }}
      title={t("offboarding.dialog.title", { person: person.fullName })}
      description={t("offboarding.dialog.description")}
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
        <div className="sunk col" style={{ padding: 12, gap: 8 }}>
          <span>
            {consequences.hasAuthUser
              ? t("offboarding.dialog.signInBlocked")
              : t("offboarding.dialog.noSignIn")}
          </span>
          <span>{accountsLine}</span>
          <span>{grantsLine}</span>
          <span className="sm mu">{t("offboarding.dialog.requestsCancelled")}</span>
        </div>

        <form.Field name="justification">
          {(field) => {
            const fieldErr =
              field.state.meta.errors.length > 0 ? String(field.state.meta.errors[0]) : undefined;
            return (
              <TextField
                id="offboard-justification"
                label={t("offboarding.dialog.reasonLabel")}
                placeholder={t("offboarding.dialog.reasonPlaceholder")}
                hint={t("offboarding.dialog.reasonHint")}
                error={fieldErr}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  setDiscardPromptOpen(false);
                  field.handleChange(e.target.value);
                }}
              />
            );
          }}
        </form.Field>

        <form.Field name="confirmLogin">
          {(field) => {
            const fieldErr =
              field.state.meta.errors.length > 0 ? String(field.state.meta.errors[0]) : undefined;
            return (
              <TextField
                id="offboard-confirm-login"
                label={t("offboarding.dialog.loginLabel", { login: person.login })}
                placeholder={person.login}
                hint={t("offboarding.dialog.loginHint")}
                error={fieldErr}
                autoComplete="off"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  setDiscardPromptOpen(false);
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

        {discardPromptOpen ? (
          <div className="sunk col" style={{ padding: 12, gap: 12 }} role="alert">
            <span className="b">{t("offboarding.dialog.discardPrompt")}</span>
            <div className="row" style={{ gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <Button variant="secondary" size="sm" onClick={() => setDiscardPromptOpen(false)}>
                {t("offboarding.dialog.discardKeep")}
              </Button>
              <Button variant="danger" size="sm" onClick={confirmForceClose}>
                {t("offboarding.dialog.discardConfirm")}
              </Button>
            </div>
          </div>
        ) : null}

        <form.Subscribe
          selector={(state) => ({
            justification: state.values.justification,
            confirmLogin: state.values.confirmLogin,
          })}
        >
          {({ justification, confirmLogin }) => {
            const canConfirm = justification.trim().length > 0 && confirmLogin === person.login;

            return (
              <div className="dialog-actions">
                <Button
                  variant="secondary"
                  size="md"
                  disabled={offboardMutation.isPending}
                  onClick={requestClose}
                >
                  {t("common.keep")}
                </Button>
                <Button
                  type="submit"
                  variant="dangerFilled"
                  size="md"
                  disabled={!canConfirm}
                  busy={offboardMutation.isPending}
                  busyLabel={t("offboarding.dialog.busy")}
                >
                  {t("offboarding.dialog.confirm", { person: person.fullName })}
                </Button>
              </div>
            );
          }}
        </form.Subscribe>
      </form>
    </FormDialog>
  );
}
