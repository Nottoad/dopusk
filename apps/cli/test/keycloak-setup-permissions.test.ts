import { describe, expect, test } from "bun:test";
import {
  computeForbiddenRoleClosure,
  type RoleCompositeNode,
} from "../src/keycloak-setup/setup-permissions";

describe("computeForbiddenRoleClosure", () => {
  test("includes direct and 2-level nested realm/client composites while excluding benign composites", () => {
    const tree: RoleCompositeNode[] = [
      { id: "realm-admin-custom", compositeIds: [] },
      { id: "rm-view-users", compositeIds: [] },
      { id: "app-viewer", compositeIds: [] },
      { id: "sample-reader", compositeIds: [] },
      { id: "direct-realm-composite", compositeIds: ["realm-admin-custom", "app-viewer"] },
      { id: "nested-realm-composite", compositeIds: ["direct-realm-composite"] },
      { id: "direct-client-composite", compositeIds: ["rm-view-users"] },
      { id: "nested-cross-composite", compositeIds: ["direct-client-composite"] },
      { id: "benign-composite", compositeIds: ["app-viewer", "sample-reader"] },
      { id: "nested-benign-composite", compositeIds: ["benign-composite"] },
    ];

    const closure = new Set(
      computeForbiddenRoleClosure(tree, ["realm-admin-custom", "rm-view-users"]),
    );

    expect(closure).toEqual(
      new Set([
        "realm-admin-custom",
        "rm-view-users",
        "direct-realm-composite",
        "nested-realm-composite",
        "direct-client-composite",
        "nested-cross-composite",
      ]),
    );
    expect(closure.has("benign-composite")).toBe(false);
    expect(closure.has("nested-benign-composite")).toBe(false);
    expect(closure.has("app-viewer")).toBe(false);
    expect(closure.has("sample-reader")).toBe(false);
  });

  test("handles cyclic composite graphs and empty seeds without looping", () => {
    const cyclic: RoleCompositeNode[] = [
      { id: "forbidden", compositeIds: [] },
      { id: "cycle-benign-a", compositeIds: ["cycle-benign-b"] },
      { id: "cycle-benign-b", compositeIds: ["cycle-benign-a"] },
      { id: "cycle-bad-a", compositeIds: ["cycle-bad-b", "forbidden"] },
      { id: "cycle-bad-b", compositeIds: ["cycle-bad-a"] },
    ];

    const closure = new Set(computeForbiddenRoleClosure(cyclic, ["forbidden"]));
    expect(closure).toEqual(new Set(["forbidden", "cycle-bad-a", "cycle-bad-b"]));
    expect(computeForbiddenRoleClosure(cyclic, [])).toEqual([]);
  });
});
