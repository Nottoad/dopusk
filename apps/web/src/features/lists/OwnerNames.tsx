import type { OwnerPerson } from "@dopusk/contract";
import { Avatar } from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { useI18n } from "../../lib/i18n";
import "./owners.css";

export function OwnerNames({ owners, href }: { owners: readonly OwnerPerson[]; href: string }) {
  const { t } = useI18n();
  const remaining = owners.slice(2);
  return (
    <div className="owner-names gap-1">
      {owners.slice(0, 2).map((owner) => (
        <span className="owner-name gap-2" key={owner.id}>
          <Avatar seed={owner.login} size={24} />
          <span>{owner.fullName}</span>
        </span>
      ))}
      {remaining.length ? (
        <Link
          to={href as "/"}
          className="sm"
          title={remaining.map((owner) => owner.fullName).join(", ")}
        >
          {t("common.morePeople", { count: remaining.length })}
        </Link>
      ) : null}
    </div>
  );
}
