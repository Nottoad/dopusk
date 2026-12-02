import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { getCurrentReturnTo, markSessionExpired, redirectToSignIn } from "./authRedirect";
import { ApiError } from "./errors";

export interface CreateQueryClientOptions {
  onUnauthenticated?: (returnTo: string) => void;
  retry?: boolean | number;
}

function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return false;
  }
  return failureCount < 1;
}

export function createQueryClient(options: CreateQueryClientOptions = {}): QueryClient {
  const handleUnauthenticated = options.onUnauthenticated ?? redirectToSignIn;

  let client: QueryClient;

  const handleError = (error: unknown): void => {
    if (!(error instanceof ApiError)) {
      return;
    }
    if (error.is("unauthenticated")) {
      if (client.getQueryData(["me"]) !== undefined) {
        markSessionExpired();
      }
      client.removeQueries({ queryKey: ["me"] });
      handleUnauthenticated(getCurrentReturnTo());
      return;
    }
    if (error.is("forbidden")) {
      void client.invalidateQueries({ queryKey: ["me"] });
    }
  };

  client = new QueryClient({
    queryCache: new QueryCache({
      onError: handleError,
    }),
    mutationCache: new MutationCache({
      onError: (error, variables, _context, mutation) => {
        const isSessionCurrent = mutation.meta?.isSessionCurrent;
        if (typeof isSessionCurrent === "function" && !isSessionCurrent(variables)) return;
        handleError(error);
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: options.retry ?? shouldRetryRequest,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });

  return client;
}
