import type { ContractHandlers } from "@dopusk/contract";
import { type ApiApp, type ApiDeps, createApp } from "../src/index";

interface TestApiDeps extends Omit<ApiDeps, "auth" | "overrideHandlers"> {
  handlers?: Partial<ContractHandlers>;
}

export function createTestApp({ handlers, ...deps }: TestApiDeps): ApiApp {
  return createApp({
    ...deps,
    auth: {
      handler: () => {
        throw new Error("This test must configure sign-in before using an auth route");
      },
    },
    resolveActor: deps.resolveActor ?? (async () => null),
    overrideHandlers: (defaults) => ({ ...defaults, ...handlers }),
  });
}
