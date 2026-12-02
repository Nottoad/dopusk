import type { SetOwnersBody, SystemObjectsQuery } from "@dopusk/contract";
import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { api } from "../lib/api";
import { unwrapEden } from "../lib/errors";

export const systemKeys = {
  all: ["systems"] as const,
  publicList: ["systems", "public"] as const,
  adminList: ["systems", "admin"] as const,
  objects: (code: string, query?: SystemObjectsQuery) =>
    ["systems", "objects", code, query ?? {}] as const,
};

export function systemsQueryOptions() {
  return queryOptions({
    queryKey: systemKeys.publicList,
    queryFn: async () => unwrapEden(await api.api.systems.get()),
  });
}

export function adminSystemsQueryOptions() {
  return queryOptions({
    queryKey: systemKeys.adminList,
    queryFn: async () => unwrapEden(await api.api.admin.systems.get()),
  });
}

export function systemObjectsQueryOptions(code: string, query?: SystemObjectsQuery) {
  return queryOptions({
    queryKey: systemKeys.objects(code, query),
    queryFn: async () =>
      unwrapEden(await api.api.admin.systems({ code }).objects.get({ query: query ?? {} })),
  });
}

export function refreshSystemSnapshotMutationOptions() {
  return mutationOptions({
    mutationFn: async (code: string) =>
      unwrapEden(await api.api.admin.systems({ code }).refresh.post()),
  });
}

export function checkSystemConnectionMutationOptions() {
  return mutationOptions({
    mutationFn: async (code: string) =>
      unwrapEden(await api.api.admin.systems({ code }).check.post()),
  });
}

export function setSystemOwnersMutationOptions() {
  return mutationOptions({
    mutationFn: async ({ code, body }: { code: string; body: SetOwnersBody }) =>
      unwrapEden(await api.api.admin.systems({ code }).owners.put(body)),
  });
}
