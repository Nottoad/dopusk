import type { OwnerPerson } from "@dopusk/contract";
import { Avatar } from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { useI18n } from "../../lib/i18n";
import "./owners.css";

export function OwnerNames({ owners, href }: { owners: readonly OwnerPerson[]; href: string }) {
  const { t } = useI18n();
  const remaining = owners.slice(3);
  const ownerNames = owners.map((owner) => owner.fullName).join(", ");
  return (
    <Link to={href as "/"} className="row gap-2" title={ownerNames} aria-label={ownerNames}>
      <span className="avs overlap" aria-hidden="true">
        {owners.slice(0, 3).map((owner) => (
          <Avatar key={owner.id} seed={owner.login} size={24} />
        ))}
      </span>
      <span>{owners[0]?.fullName}</span>
      {remaining.length ? (
        <span className="sm">{t("common.morePeople", { count: remaining.length })}</span>
      ) : null}
    </Link>
  );
}
