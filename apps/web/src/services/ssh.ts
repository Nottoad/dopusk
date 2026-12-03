import type { ListSshCertificatesQuery, RequestSshCertificateBody } from "@dopusk/contract";
import { mutationOptions, queryOptions } from "@tanstack/react-query";
import { api } from "../lib/api";
import { unwrapEden } from "../lib/errors";

export const sshCertificateKeys = {
  all: ["ssh-certificates"] as const,
  list: (viewerId: number, query: ListSshCertificatesQuery) =>
    [...sshCertificateKeys.all, viewerId, query] as const,
};

export function sshCertificatesQueryOptions(viewerId: number, query: ListSshCertificatesQuery) {
  return queryOptions({
    queryKey: sshCertificateKeys.list(viewerId, query),
    queryFn: async () => unwrapEden(await api.api.ssh.certificates.get({ query })),
  });
}

export function requestSshCertificateMutationOptions() {
  return mutationOptions({
    mutationFn: async (body: RequestSshCertificateBody) =>
      unwrapEden(await api.api.ssh.certificates.post(body)),
  });
}
