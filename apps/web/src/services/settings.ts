import type { EffectiveSettingsResponse, UpdateAdminSettingsBody } from "@dopusk/contract";
import { mutationOptions, queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { unwrapEden } from "../lib/errors";

export const settingsKeys = {
  all: ["settings"] as const,
  effective: ["settings", "effective"] as const,
  admin: ["settings", "admin"] as const,
};

export function effectiveSettingsQueryOptions() {
  return queryOptions({
    queryKey: settingsKeys.effective,
    queryFn: async () => unwrapEden(await api.api.settings.effective.get()),
  });
}

// The server refuses a request for another person while request visibility is `participants`,
// except for an admin, who reads every request in that mode.
export function canRequestForOthers(
  settings: EffectiveSettingsResponse | undefined,
  me: { role: "admin" | "user" } | undefined,
): boolean {
  return (
    settings?.requestForOthers === true &&
    (settings.requestVisibility === "all" || me?.role === "admin")
  );
}

export function adminSettingsQueryOptions() {
  return queryOptions({
    queryKey: settingsKeys.admin,
    queryFn: async () => unwrapEden(await api.api.admin.settings.get()),
  });
}

export function updateAdminSettingsMutationOptions() {
  return mutationOptions({
    mutationFn: async (body: UpdateAdminSettingsBody) =>
      unwrapEden(await api.api.admin.settings.put(body)),
  });
}

export function useEffectiveSettings() {
  return useQuery(effectiveSettingsQueryOptions());
}
