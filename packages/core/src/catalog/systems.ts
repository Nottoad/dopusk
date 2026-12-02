import type { SystemsListResponse } from "@dopusk/contract";
import type { Actor } from "../actor";
import { requireAuth } from "../auth";
import type { CatalogDb } from "./service";

export async function listSystems(
  db: CatalogDb,
  actor: Actor | null,
): Promise<SystemsListResponse> {
  requireAuth(actor);
  const rows = await db
    .selectFrom("target_system")
    .select(["code", "name", "mark", "icon_at"])
    .orderBy("name", "asc")
    .orderBy("code", "asc")
    .execute();
  return {
    items: rows.map((row) => ({
      code: row.code,
      name: row.name,
      mark: row.mark,
      ...(row.icon_at !== null ? { iconAt: row.icon_at.toISOString() } : {}),
    })),
  };
}
