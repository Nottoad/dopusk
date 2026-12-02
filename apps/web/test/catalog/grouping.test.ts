import { afterEach, describe, expect, it } from "vitest";
import {
  CATALOG_GROUP_MODE_STORAGE_KEY,
  type CatalogGroupableItem,
  getRoleRank,
  groupCatalogRows,
  parseAccessCode,
  readStoredGroupMode,
  UNKNOWN_ROLE_RANK,
  writeStoredGroupMode,
} from "../../src/features/catalog/grouping";

function makeItem(
  code: string,
  opts?: { name?: string; systemCode?: string; systemName?: string },
): CatalogGroupableItem {
  return {
    code,
    name: opts?.name ?? code,
    system: {
      code: opts?.systemCode ?? "keycloak",
      name: opts?.systemName ?? "Keycloak",
    },
  };
}

afterEach(() => {
  window.localStorage.clear();
});

describe("parseAccessCode", () => {
  it("extracts application prefix and known role from <app>-<role> codes", () => {
    expect(parseAccessCode("airflow-admin")).toEqual({
      prefix: "airflow",
      suffix: "admin",
      app: "airflow",
      role: "admin",
      roleRank: 6,
      knownRole: true,
    });
    expect(parseAccessCode("data-platform-viewer")).toEqual({
      prefix: "data-platform",
      suffix: "viewer",
      app: "data-platform",
      role: "viewer",
      roleRank: 0,
      knownRole: true,
    });
    expect(parseAccessCode("grafana-editors")).toMatchObject({
      app: "grafana",
      role: "editors",
      roleRank: 3,
      knownRole: true,
    });
    expect(parseAccessCode("k8s-readonly")).toMatchObject({
      app: "k8s",
      role: "readonly",
      roleRank: 0,
      knownRole: true,
    });
  });

  it("treats codes without a known role or without a valid hyphen split as unmatched", () => {
    expect(parseAccessCode("gitlab-core")).toEqual({
      prefix: "gitlab",
      suffix: "core",
      app: null,
      role: null,
      roleRank: UNKNOWN_ROLE_RANK,
      knownRole: false,
    });
    expect(parseAccessCode("vpn")).toEqual({
      prefix: null,
      suffix: null,
      app: null,
      role: null,
      roleRank: UNKNOWN_ROLE_RANK,
      knownRole: false,
    });
    expect(parseAccessCode("-admin")).toMatchObject({ app: null, role: null, knownRole: false });
    expect(parseAccessCode("airflow-")).toMatchObject({ app: null, role: null, knownRole: false });
    expect(parseAccessCode("catalog-item-101")).toEqual({
      prefix: null,
      suffix: null,
      app: null,
      role: null,
      roleRank: UNKNOWN_ROLE_RANK,
      knownRole: false,
    });
  });

  it("assigns strictly increasing ranks across role levels", () => {
    expect(getRoleRank("viewer")).toBe(getRoleRank("reader"));
    expect(getRoleRank("reader")).toBe(getRoleRank("read"));
    expect(getRoleRank("read")).toBe(getRoleRank("ro"));

    expect(getRoleRank("viewer")).toBeLessThan(getRoleRank("guest"));
    expect(getRoleRank("guest")).toBeLessThan(getRoleRank("reporter"));
    expect(getRoleRank("reporter")).toBeLessThan(getRoleRank("user"));
    expect(getRoleRank("user")).toBe(getRoleRank("editor"));
    expect(getRoleRank("editor")).toBe(getRoleRank("writer"));
    expect(getRoleRank("writer")).toBe(getRoleRank("rw"));
    expect(getRoleRank("user")).toBeLessThan(getRoleRank("developer"));
    expect(getRoleRank("developer")).toBe(getRoleRank("dev"));
    expect(getRoleRank("developer")).toBeLessThan(getRoleRank("maintainer"));
    expect(getRoleRank("maintainer")).toBe(getRoleRank("operator"));
    expect(getRoleRank("maintainer")).toBeLessThan(getRoleRank("admin"));
    expect(getRoleRank("admin")).toBe(getRoleRank("owner"));
    expect(getRoleRank("admin")).toBeLessThan(getRoleRank("analyst"));
  });
});

describe("groupCatalogRows", () => {
  it("sorts groups alphabetically, places Other last, and orders roles by level inside each group", () => {
    const items = [
      makeItem("zebra-admin"),
      makeItem("airflow-owner"),
      makeItem("airflow-analyst"),
      makeItem("airflow-dev"),
      makeItem("airflow-reporter"),
      makeItem("airflow-guest"),
      makeItem("airflow-editor"),
      makeItem("airflow-maintainer"),
      makeItem("airflow-viewer"),
      makeItem("airflow-auditor"),
      makeItem("vpn"),
      makeItem("gitlab-core", { systemCode: "gitlab", systemName: "GitLab" }),
    ];

    const groups = groupCatalogRows(items, (item) => item, {
      mode: "app",
      otherLabel: "Other",
    });

    expect(
      groups.map((g) => ({ title: g.title, count: g.rows.length, isOther: g.isOther })),
    ).toEqual([
      { title: "airflow", count: 9, isOther: false },
      { title: "zebra", count: 1, isOther: false },
      { title: "Other", count: 2, isOther: true },
    ]);

    expect(groups[0]?.rows.map((item) => item.code)).toEqual([
      "airflow-viewer",
      "airflow-guest",
      "airflow-reporter",
      "airflow-editor",
      "airflow-dev",
      "airflow-maintainer",
      "airflow-owner",
      "airflow-analyst",
      "airflow-auditor",
    ]);

    expect(groups[2]?.rows.map((item) => item.code)).toEqual(["vpn", "gitlab-core"]);
    expect(groups[2]?.note).toBe("Keycloak · GitLab");
  });

  it("groups items with a shared prefix even when suffixes are not known roles", () => {
    const items = [makeItem("billing-us"), makeItem("billing-eu"), makeItem("standalone-single")];

    const groups = groupCatalogRows(items, (item) => item, {
      mode: "app",
      otherLabel: "Другое",
    });

    expect(groups.map((g) => g.title)).toEqual(["billing", "Другое"]);
    expect(groups[0]?.rows.map((item) => item.code)).toEqual(["billing-eu", "billing-us"]);
    expect(groups[1]?.rows.map((item) => item.code)).toEqual(["standalone-single"]);
  });

  it("groups items with a shared prefix when suffixes are non-ASCII letters", () => {
    const items = [
      makeItem("billing-поддержка"),
      makeItem("billing-аудит"),
      makeItem("standalone-single"),
    ];

    expect(parseAccessCode("billing-аудит")).toMatchObject({
      prefix: "billing",
      suffix: "аудит",
      app: null,
      role: null,
      knownRole: false,
    });

    const groups = groupCatalogRows(items, (item) => item, {
      mode: "app",
      otherLabel: "Другое",
    });

    expect(groups.map((g) => g.title)).toEqual(["billing", "Другое"]);
    expect(groups[0]?.rows.map((item) => item.code)).toEqual([
      "billing-аудит",
      "billing-поддержка",
    ]);
    expect(groups[1]?.rows.map((item) => item.code)).toEqual(["standalone-single"]);
  });

  it("restores system grouping in first-seen order without note in system mode", () => {
    const items = [
      makeItem("grafana-admin", { systemCode: "keycloak", systemName: "Keycloak" }),
      makeItem("gitlab-core", { systemCode: "gitlab", systemName: "GitLab" }),
      makeItem("grafana-viewer", { systemCode: "keycloak", systemName: "Keycloak" }),
    ];

    const groups = groupCatalogRows(items, (item) => item, {
      mode: "system",
      otherLabel: "Other",
    });

    expect(groups).toEqual([
      {
        key: "sys:keycloak",
        title: "Keycloak",
        isOther: false,
        rows: [items[0], items[2]],
      },
      {
        key: "sys:gitlab",
        title: "GitLab",
        isOther: false,
        rows: [items[1]],
      },
    ]);
  });
});

describe("stored group mode preference", () => {
  it("defaults to app and persists system locally", () => {
    expect(readStoredGroupMode(CATALOG_GROUP_MODE_STORAGE_KEY)).toBe("app");
    writeStoredGroupMode(CATALOG_GROUP_MODE_STORAGE_KEY, "system");
    expect(readStoredGroupMode(CATALOG_GROUP_MODE_STORAGE_KEY)).toBe("system");
    window.localStorage.setItem(CATALOG_GROUP_MODE_STORAGE_KEY, "unexpected");
    expect(readStoredGroupMode(CATALOG_GROUP_MODE_STORAGE_KEY)).toBe("app");
  });
});
