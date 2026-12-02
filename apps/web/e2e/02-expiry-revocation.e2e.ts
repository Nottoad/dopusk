import { expect, test } from "@playwright/test";
import {
  approveRequestInQueue,
  createKeycloakUser,
  getKeycloakGroupMemberUsernames,
  shiftStandClock,
  signInInBrowser,
  submitAccessRequest,
} from "./helpers";

test("Scenario 2: grant expiry passes via clock shift, member is removed from Keycloak group and grant is revoked", async ({
  browser,
}) => {
  const employee = await createKeycloakUser("s2");
  const initialMembers = await getKeycloakGroupMemberUsernames("/dev-team/backend");
  expect(initialMembers).not.toContain(employee.username);

  const employeeContext = await browser.newContext();
  const adminContext = await browser.newContext();

  try {
    const employeePage = await employeeContext.newPage();
    await signInInBrowser(employeePage, employee.username);

    const requestId = await submitAccessRequest(
      employeePage,
      "Keycloak · dev-team-backend",
      `Need temporary backend access for release hotfix (${employee.username})`,
    );

    const adminPage = await adminContext.newPage();
    await signInInBrowser(adminPage, "dopusk-admin");
    await approveRequestInQueue(
      adminPage,
      requestId,
      "Keycloak · dev-team-backend",
      /Approved: Dev Team Backend/,
    );

    await expect
      .poll(async () => await getKeycloakGroupMemberUsernames("/dev-team/backend"), {
        timeout: 45_000,
        intervals: [1000],
      })
      .toContain(employee.username);

    shiftStandClock("+35d");

    await expect
      .poll(async () => await getKeycloakGroupMemberUsernames("/dev-team/backend"), {
        timeout: 120_000,
        intervals: [2000],
      })
      .not.toContain(employee.username);

    await expect
      .poll(
        async () => {
          const res = await employeePage.request.get("/api/grants/mine?history=true");
          if (!res.ok()) return undefined;
          const body = (await res.json()) as {
            items: Array<{
              entitlement: { code: string };
              status: string;
              revokeReason?: string;
            }>;
          };
          const match = body.items.find((item) => item.entitlement.code === "dev-team-backend");
          return match ? `${match.status}:${match.revokeReason ?? ""}` : undefined;
        },
        {
          timeout: 30_000,
          intervals: [1000],
        },
      )
      .toBe("revoked:expired");

    await employeePage.goto("/?tab=history");
    const historyRow = employeePage
      .locator("tbody tr")
      .filter({ has: employeePage.getByText("Keycloak · dev-team-backend", { exact: true }) });
    await expect(historyRow).toBeVisible();
    await expect(historyRow.getByText("expired", { exact: true })).toBeVisible();
  } finally {
    shiftStandClock("reset");
    await employeeContext.close();
    await adminContext.close();
  }
});
