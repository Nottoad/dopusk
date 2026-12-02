import type { MeResponse, PersonCard } from "@dopusk/contract";
import { Button } from "@dopusk/ui";
import { useI18n } from "../../../lib/i18n";
import { isLastAdminTarget } from "../../offboarding";

export interface PersonAdminActionsProps {
  card: PersonCard;
  me: MeResponse | undefined;
  isOwnPage: boolean;
  onOffboardClick: () => void;
  onOpenOffboardingTab: () => void;
  showProgressShortcut: boolean;
}

export function PersonAdminActions({
  card,
  me,
  isOwnPage,
  onOffboardClick,
  onOpenOffboardingTab,
  showProgressShortcut,
}: PersonAdminActionsProps) {
  const { t } = useI18n();
  const isAdmin = me?.role === "admin";
  if (!isAdmin) return null;

  if (card.offboarding) {
    if (!showProgressShortcut) return null;
    return (
      <Button variant="secondary" size="sm" onClick={onOpenOffboardingTab}>
        {t("offboarding.action.openProgress")}
      </Button>
    );
  }

  if (card.person.status === "disabled") {
    return null;
  }

  if (isOwnPage) {
    return <span className="sm mu">{t("people.admin.cannotOffboardSelf")}</span>;
  }

  if (isLastAdminTarget(card, me)) {
    return <span className="sm mu">{t("reason.auth.last_admin")}</span>;
  }

  return (
    <Button variant="danger" size="sm" onClick={onOffboardClick}>
      {t("offboarding.action.start")}
    </Button>
  );
}
