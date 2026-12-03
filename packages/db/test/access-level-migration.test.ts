import { expect, it } from "bun:test";
import { fileURLToPath } from "node:url";
import { createTestDatabase } from "@dopusk/testing";
import { Migrator } from "kysely/migration";
import { TSFileMigrationProvider } from "kysely-ctl";
import { migrateToLatest } from "../src/index";

it("renames the GitLab entitlement level on a populated database and restores it on rollback", async () => {
  const { ownerDb: db, stop } = await createTestDatabase();
  try {
    const migrator = new Migrator({
      db,
      provider: new TSFileMigrationProvider({
        migrationFolder: fileURLToPath(new URL("../src/migrations", import.meta.url)),
      }),
    });
    const previousMigration = "009_drift_object";
    const baseline = await migrator.migrateTo(previousMigration);
    if (baseline.error) throw baseline.error;

    const gitlab = await db
      .insertInto("target_system")
      .values({ code: "gitlab", name: "GitLab", connector_type: "gitlab", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    const keycloak = await db
      .insertInto("target_system")
      .values({ code: "keycloak", name: "Keycloak", connector_type: "keycloak", mark: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();

    const group = { object: "group:team", accessLevel: "developer", metadata: { imported: true } };
    const project = { object: "project:team/app", accessLevel: "reporter" };
    const noLevel = { object: "group:empty" };
    const otherConnector = { object: "/other", accessLevel: "guest" };

    await db
      .insertInto("entitlement")
      .values([
        { system_id: gitlab.id, code: "a-group", name: "Group", external_ref: group },
        { system_id: gitlab.id, code: "b-project", name: "Project", external_ref: project },
        { system_id: gitlab.id, code: "c-empty", name: "Empty", external_ref: noLevel },
        { system_id: keycloak.id, code: "d-other", name: "Other", external_ref: otherConnector },
      ])
      .execute();

    const readRefs = async () =>
      (await db.selectFrom("entitlement").select("external_ref").orderBy("code").execute()).map(
        (row) => row.external_ref,
      );

    await migrateToLatest(db);
    expect(await readRefs()).toEqual([
      { object: group.object, level: "developer", metadata: group.metadata },
      { object: project.object, level: "reporter" },
      noLevel,
      otherConnector,
    ]);

    const rollback = await migrator.migrateTo(previousMigration);
    if (rollback.error) throw rollback.error;
    expect(await readRefs()).toEqual([group, project, noLevel, otherConnector]);
  } finally {
    await stop();
  }
}, 60_000);
