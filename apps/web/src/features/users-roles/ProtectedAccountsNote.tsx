import { useQuery } from "@tanstack/react-query";
import { useI18n } from "../../lib/i18n";
import { adminSystemsQueryOptions } from "../../services";

export interface AdminRoleChange {
  kind: "granted" | "revoked";
  name: string;
}

// The note only makes sense where a Keycloak service client guards the protected accounts.
export function ProtectedAccountsNote({ change }: { change: AdminRoleChange | null }) {
  const { t } = useI18n();
  const systemsQuery = useQuery({ ...adminSystemsQueryOptions(), enabled: change !== null });
  const hasKeycloak = systemsQuery.data?.items.some((system) => system.type === "keycloak");

  if (!change || !hasKeycloak) {
    return null;
  }

  return (
    <div className="sunk setup-note" role="status">
      <span className="sm">
        {t(
          change.kind === "granted"
            ? "users.protectedAccounts.granted"
            : "users.protectedAccounts.revoked",
          { person: change.name },
        )}
      </span>
    </div>
  );
}
