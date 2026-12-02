import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { api } from "../lib/api";
import { unwrapEden } from "../lib/errors";

export const setupKeys = {
  all: ["setup"] as const,
  state: ["setup", "state"] as const,
};

export function setupStateQueryOptions() {
  return queryOptions({
    queryKey: setupKeys.state,
    staleTime: 0,
    queryFn: async () => unwrapEden(await api.api.admin.setup.get()),
  });
}

export function completeSetupMutationOptions() {
  return mutationOptions({
    mutationFn: async () => unwrapEden(await api.api.admin.setup.complete.post()),
  });
}
