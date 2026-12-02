import type { PersonCard } from "@dopusk/contract";
import { selectPlural } from "@dopusk/i18n";
import { ConfirmDialog, useToast } from "@dopusk/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError, getErrorDisplay } from "../../../lib/errors";
import { useI18n } from "../../../lib/i18n";
import { peopleKeys, reactivatePersonMutationOptions } from "../../../services";

export interface ReactivatePersonDialogProps {
  open: boolean;
  card: PersonCard;
  onOpenChange: (open: boolean) => void;
}

export function ReactivatePersonDialog({ open, card, onOpenChange }: ReactivatePersonDialogProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const reactivateMutation = useMutation(reactivatePersonMutationOptions());
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setServerError(null);
    }
  }, [open]);

  const { person } = card;
  const disabledAccountsCount = (card.accounts ?? []).filter((a) => Boolean(a.disabledAt)).length;

  const accountsLine =
    disabledAccountsCount > 0
      ? selectPlural(disabledAccountsCount, locale, {
          one: t("people.admin.reactivate.accountsClearedOne", { count: disabledAccountsCount }),
          few: t("people.admin.reactivate.accountsClearedFew", { count: disabledAccountsCount }),
          other: t("people.admin.reactivate.accountsClearedOther", {
            count: disabledAccountsCount,
          }),
        })
      : null;

  const handleConfirm = async () => {
    setServerError(null);
    try {
      await reactivateMutation.mutateAsync(person.id);
      await queryClient.invalidateQueries({ queryKey: peopleKeys.all });
      onOpenChange(false);
      toast.showSuccess(t("people.admin.reactivate.toast", { person: person.fullName }));
    } catch (err) {
      setServerError(getErrorDisplay(err, locale).description);
      if (err instanceof ApiError && (err.is("forbidden") || err.is("conflict"))) {
        void queryClient.invalidateQueries({ queryKey: peopleKeys.detail(person.id) });
      }
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!reactivateMutation.isPending) {
          onOpenChange(next);
        }
      }}
      title={t("people.admin.reactivate.title", { person: person.fullName })}
      description={t("people.admin.reactivate.description")}
      confirmLabel={t("people.admin.reactivate.confirm")}
      cancelLabel={t("common.back")}
      intent="default"
      busy={reactivateMutation.isPending}
      busyLabel={t("people.admin.reactivate.busy")}
      error={serverError ?? undefined}
      onConfirm={() => {
        void handleConfirm();
      }}
    >
      <div className="sunk col" style={{ padding: 12, gap: 8 }}>
        <span>{t("people.admin.reactivate.statusActive")}</span>
        <span>
          {card.authUser
            ? t("people.admin.reactivate.signInUnblocked")
            : t("people.admin.reactivate.noSignIn")}
        </span>
        {accountsLine ? <span>{accountsLine}</span> : null}
        <span className="sm mu">{t("people.admin.reactivate.accessNotRestored")}</span>
      </div>
    </ConfirmDialog>
  );
}
