import type { SnapshotObject } from "@dopusk/contract";
import { Button, Checkbox, EmptyState, SkeletonRows, Tag, TextField } from "@dopusk/ui";
import { useMemo } from "react";
import { useI18n } from "../../lib/i18n";
import type { KeycloakRolesSelection } from "./CatalogAdminShared";

export interface KeycloakGroupSectionProps {
  groupPath: string;
  onGroupPathChange: (value: string) => void;
  groupPathError?: string;
  isPathLocked: boolean;
  snapshotObjects: readonly SnapshotObject[];
  snapshotMissing: boolean;
  isLoadingObjects: boolean;
  isRefreshingSnapshot: boolean;
  onRefreshSnapshot: () => void;
  roles: KeycloakRolesSelection;
  onRolesChange: (next: KeycloakRolesSelection) => void;
}

function getGroupPathFromObject(obj: SnapshotObject): string {
  if (typeof obj.attrs.path === "string" && obj.attrs.path.length > 0) {
    return obj.attrs.path;
  }
  return obj.name ?? obj.externalId;
}

// `externalRef` roles are bare names; the snapshot names a client role "<client>:<role>".
function getRoleName(obj: SnapshotObject): string {
  if (typeof obj.attrs.role === "string" && obj.attrs.role.length > 0) {
    return obj.attrs.role;
  }
  return obj.name ?? obj.externalId;
}

export function KeycloakGroupSection({
  groupPath,
  onGroupPathChange,
  groupPathError,
  isPathLocked,
  snapshotObjects,
  snapshotMissing,
  isLoadingObjects,
  isRefreshingSnapshot,
  onRefreshSnapshot,
  roles,
  onRolesChange,
}: KeycloakGroupSectionProps) {
  const { t } = useI18n();

  const groups = useMemo(
    () => snapshotObjects.filter((obj) => obj.kind === "group"),
    [snapshotObjects],
  );

  const groupSuggestions = useMemo(() => {
    const query = groupPath.trim().toLowerCase();
    return groups
      .map((g) => ({
        id: g.externalId,
        path: getGroupPathFromObject(g),
      }))
      .filter((g) => !query || g.path.toLowerCase().includes(query))
      .slice(0, 6);
  }, [groups, groupPath]);

  const existsInSnapshot = useMemo(
    () =>
      groupPath.trim().length > 0 &&
      groups.some((g) => getGroupPathFromObject(g) === groupPath.trim()),
    [groups, groupPath],
  );

  const realmRoles = useMemo(
    () =>
      snapshotObjects.filter(
        (obj) => obj.kind === "role" && (obj.attrs.scope === "realm" || !obj.parentExternalId),
      ),
    [snapshotObjects],
  );

  const clientRolesByClient = useMemo(() => {
    const map = new Map<string, SnapshotObject[]>();
    for (const obj of snapshotObjects) {
      if (obj.kind !== "role") continue;
      if (obj.attrs.scope === "realm" || !obj.parentExternalId) continue;
      const clientId =
        typeof obj.attrs.clientId === "string" && obj.attrs.clientId.length > 0
          ? obj.attrs.clientId
          : obj.parentExternalId;
      const list = map.get(clientId);
      if (list) {
        list.push(obj);
      } else {
        map.set(clientId, [obj]);
      }
    }
    return map;
  }, [snapshotObjects]);

  const toggleRealmRole = (roleName: string, checked: boolean) => {
    const next = checked
      ? Array.from(new Set([...roles.realmRoles, roleName]))
      : roles.realmRoles.filter((r) => r !== roleName);
    onRolesChange({ ...roles, realmRoles: next });
  };

  const toggleClientRole = (clientId: string, roleName: string, checked: boolean) => {
    const current = roles.clientRoles[clientId] ?? [];
    const nextList = checked
      ? Array.from(new Set([...current, roleName]))
      : current.filter((r) => r !== roleName);
    const nextClients = { ...roles.clientRoles };
    if (nextList.length === 0) {
      delete nextClients[clientId];
    } else {
      nextClients[clientId] = nextList;
    }
    onRolesChange({ ...roles, clientRoles: nextClients });
  };

  const pathHint = isPathLocked
    ? t("catalogAdmin.form.groupPathLocked")
    : existsInSnapshot
      ? t("catalogAdmin.form.groupPathExistingHint")
      : t("catalogAdmin.form.groupPathNewHint");

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="col" style={{ gap: 8 }}>
        <TextField
          id="catalog-admin-group-path"
          label={t("catalogAdmin.form.groupPath")}
          placeholder={t("catalogAdmin.form.groupPathPlaceholder")}
          value={groupPath}
          readOnly={isPathLocked}
          error={groupPathError}
          hint={pathHint}
          onChange={(e) => onGroupPathChange(e.target.value)}
        />

        {!isPathLocked && !snapshotMissing && groupSuggestions.length > 0 ? (
          <div className="col" style={{ gap: 4 }}>
            <span className="sm mu">{t("catalogAdmin.form.groupSuggestions")}</span>
            <div className="pills">
              {groupSuggestions.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={g.path === groupPath.trim() ? "pill on" : "pill"}
                  onClick={() => onGroupPathChange(g.path)}
                >
                  <span className="mono">{g.path}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {isLoadingObjects ? (
        <SkeletonRows rows={3} />
      ) : snapshotMissing ? (
        <EmptyState
          variant="inline"
          title={t("catalogAdmin.form.rolesSnapshotMissing")}
          description={t("catalogAdmin.form.rolesSnapshotMissingBody")}
          action={
            <Button
              variant="secondary"
              size="sm"
              busy={isRefreshingSnapshot}
              busyLabel={t("common.sending")}
              onClick={onRefreshSnapshot}
            >
              {t("common.refresh")}
            </Button>
          }
        />
      ) : (
        <div className="col" style={{ gap: 16 }}>
          {realmRoles.length > 0 ? (
            <div className="col" style={{ gap: 8 }}>
              <span className="lab">{t("catalogAdmin.form.realmRoles")}</span>
              <div className="col" style={{ gap: 4 }}>
                {realmRoles.map((role) => {
                  const roleName = getRoleName(role);
                  const checked = roles.realmRoles.includes(roleName);
                  const forbiddenReason =
                    typeof role.attrs.forbiddenReason === "string" && role.attrs.forbiddenReason
                      ? role.attrs.forbiddenReason
                      : t("catalogAdmin.form.roleForbiddenDefault");
                  return (
                    <div key={role.externalId} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <Checkbox
                        id={`kc-realm-role-${role.externalId}`}
                        label={roleName}
                        checked={checked}
                        disabled={Boolean(role.forbidden)}
                        onCheckedChange={(next) => toggleRealmRole(roleName, next)}
                      />
                      {role.forbidden ? (
                        <>
                          <Tag tone="warn">{t("catalogAdmin.form.roleForbidden")}</Tag>
                          <span className="sm mu">{forbiddenReason}</span>
                        </>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {clientRolesByClient.size > 0 ? (
            <div className="col" style={{ gap: 12 }}>
              <span className="lab">{t("catalogAdmin.form.clientRoles")}</span>
              {Array.from(clientRolesByClient.entries()).map(([clientId, clientRoles]) => (
                <div key={clientId} className="sunk col" style={{ gap: 4, padding: 12 }}>
                  <span className="sm b mono">{clientId}</span>
                  {clientRoles.map((role) => {
                    const roleName = getRoleName(role);
                    const checked = (roles.clientRoles[clientId] ?? []).includes(roleName);
                    const forbiddenReason =
                      typeof role.attrs.forbiddenReason === "string" && role.attrs.forbiddenReason
                        ? role.attrs.forbiddenReason
                        : t("catalogAdmin.form.roleForbiddenDefault");
                    return (
                      <div
                        key={role.externalId}
                        className="row"
                        style={{ gap: 8, flexWrap: "wrap" }}
                      >
                        <Checkbox
                          id={`kc-client-role-${clientId}-${role.externalId}`}
                          label={roleName}
                          checked={checked}
                          disabled={Boolean(role.forbidden)}
                          onCheckedChange={(next) => toggleClientRole(clientId, roleName, next)}
                        />
                        {role.forbidden ? (
                          <>
                            <Tag tone="warn">{t("catalogAdmin.form.roleForbidden")}</Tag>
                            <span className="sm mu">{forbiddenReason}</span>
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
