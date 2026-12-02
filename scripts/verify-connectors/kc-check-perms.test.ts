import { expect, test } from "bun:test";
import { checkKeycloakPerms } from "./kc-check-perms";

test("refuses non-fixture accounts before contacting Keycloak", async () => {
  let calls = 0;
  await expect(
    checkKeycloakPerms(
      {
        baseUrl: "http://keycloak.example.invalid",
        realm: "test",
        clientId: "service",
        clientSecret: "fixture-secret",
        protectedUsernames: ["administrator"],
        unprotectedUsername: "",
        testGroupName: "ordinary",
        privilegedGroupName: "privileged",
        forbiddenRealmRoleNames: ["admin"],
        forbiddenCompositeRoleNames: ["admin-composite"],
        benignCompositeRoleNames: ["reader"],
      },
      {
        fetch: async () => {
          calls++;
          throw new Error("unexpected network call");
        },
      },
    ),
  ).rejects.toThrow("Verification accounts must use the dopusk-verify- prefix");
  expect(calls).toBe(0);
});

test("refuses an enabled fixture before any administrative write", async () => {
  const writes: string[] = [];
  const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
  await expect(
    checkKeycloakPerms(
      {
        baseUrl: "http://keycloak.example.invalid",
        realm: "test",
        clientId: "service",
        clientSecret: "fixture-secret",
        protectedUsernames: ["dopusk-verify-person"],
        unprotectedUsername: "",
        testGroupName: "ordinary",
        privilegedGroupName: "privileged",
        forbiddenRealmRoleNames: ["admin"],
        forbiddenCompositeRoleNames: ["admin-composite"],
        benignCompositeRoleNames: ["reader"],
      },
      {
        fetch: async (input, init) => {
          const url = new URL(String(input));
          if (url.pathname.endsWith("/protocol/openid-connect/token"))
            return json({ access_token: "fixture-token" });
          if (init?.method && init.method !== "GET") writes.push(init.method);
          if (url.pathname.endsWith("/clients")) {
            const clientId = url.searchParams.get("clientId");
            return json([{ id: clientId, clientId }]);
          }
          if (url.pathname.endsWith("/clients/realm-management/roles"))
            return json([{ id: "rm", name: "view-users" }]);
          if (url.pathname.endsWith("/roles"))
            return json(["admin", "admin-composite", "reader"].map((name) => ({ id: name, name })));
          if (url.pathname.endsWith("/users/user/groups")) {
            return json([{ id: "privileged", name: "privileged" }]);
          }
          if (url.pathname.endsWith("/groups")) {
            const name = url.searchParams.get("search");
            return json(name ? [{ id: name, name }] : []);
          }
          if (url.pathname.endsWith("/users"))
            return json([{ id: "user", username: "dopusk-verify-person", enabled: true }]);
          throw new Error("unexpected call");
        },
      },
    ),
  ).rejects.toThrow("Verification accounts must be disabled fixtures");
  expect(writes).toEqual([]);
});
