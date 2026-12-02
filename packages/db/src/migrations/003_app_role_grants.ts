import type { Kysely } from "kysely";
import { grantAppRolePrivileges, revokeAppRolePrivileges } from "../roles";

export async function up<T>(db: Kysely<T>): Promise<void> {
  await grantAppRolePrivileges(db);
}

export async function down<T>(db: Kysely<T>): Promise<void> {
  await revokeAppRolePrivileges(db);
}
