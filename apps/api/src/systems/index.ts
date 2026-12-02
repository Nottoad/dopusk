import type { ContractHandlers } from "@dopusk/contract";
import { type Actor, getSystemIcon, listSystems } from "@dopusk/core";
import type { DopuskDatabase } from "@dopusk/db";
import { SECURITY_HEADERS } from "../http/security";

export interface SystemHandlersDeps {
  db: DopuskDatabase;
  resolveRequestActor: (request: Request) => Promise<Actor | null>;
}

export type SystemHandlerKeys = "systems.icon" | "systems.list";

function matchesEtag(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) {
    return false;
  }
  return ifNoneMatch
    .split(",")
    .some((tag) => tag.trim() === "*" || tag.trim().replace(/^W\//, "") === etag);
}

export function createSystemHandlers(
  deps: SystemHandlersDeps,
): Pick<ContractHandlers, SystemHandlerKeys> {
  return {
    "systems.list": async ({ request }) =>
      listSystems(deps.db, await deps.resolveRequestActor(request)),
    "systems.icon": async ({ request, params, headers }) => {
      const icon = await getSystemIcon(
        deps.db,
        await deps.resolveRequestActor(request),
        params.code,
      );
      const etag = `"${icon.iconAt.toISOString()}"`;
      const baseHeaders = {
        "cache-control": "private, max-age=86400",
        etag,
        ...SECURITY_HEADERS,
      };
      if (matchesEtag(headers["if-none-match"], etag)) {
        return new Response(null, { status: 304, headers: baseHeaders });
      }
      return new Response(new Uint8Array(icon.icon), {
        status: 200,
        headers: { ...baseHeaders, "content-type": icon.iconType },
      });
    },
  };
}
