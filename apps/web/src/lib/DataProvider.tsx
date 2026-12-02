import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { createQueryClient } from "./query";

export interface DataProviderProps {
  client?: QueryClient;
  onUnauthenticated?: (returnTo: string) => void;
  children: ReactNode;
}

export function DataProvider({ client, onUnauthenticated, children }: DataProviderProps) {
  const [internalClient] = useState(() => client ?? createQueryClient({ onUnauthenticated }));
  const activeClient = client ?? internalClient;

  return <QueryClientProvider client={activeClient}>{children}</QueryClientProvider>;
}
