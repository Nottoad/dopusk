import { ROUTE_KEYS, type RouteKey } from "@dopusk/contract";
import { contractHandlerMap } from "@dopusk/contract/testing";
import type { HttpHandler } from "msw";

export type ContractHandlerRegistry = Record<RouteKey, HttpHandler>;

const VERIFIED_HANDLERS: ContractHandlerRegistry = contractHandlerMap;

export function assertAllRoutesMocked(
  handlerMap: Record<string, HttpHandler | undefined> = VERIFIED_HANDLERS,
): ContractHandlerRegistry {
  const missing: string[] = [];
  for (const key of ROUTE_KEYS) {
    if (!handlerMap[key]) {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Missing MSW mock handler(s) for contract route(s): ${missing.join(", ")}`);
  }

  return handlerMap as ContractHandlerRegistry;
}

if (import.meta.main) {
  assertAllRoutesMocked();
}
