import { createMeResponse, createSecondPersonSummary } from "@dopusk/contract/testing";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  type EntityLinkViewer,
  PersonLink,
  RequestLink,
  ResourceLink,
  SystemLink,
} from "../../src/features/links";

const user = createMeResponse({ role: "user", owns: [] });
const owner = createMeResponse({ role: "user", owns: [10] });
const admin = createMeResponse({ role: "admin" });
const person = createSecondPersonSummary();
const resource = { id: 10, name: "Dashboard editor" };
const system = { code: "grafana", name: "Grafana" };
const publicSettings = { accessVisibility: "all", requestVisibility: "all" } as const;
const privateSettings = { accessVisibility: "admins", requestVisibility: "participants" } as const;

afterEach(cleanup);

function renderLinks(children: ReactNode, pathname = "/") {
  const root = createRootRoute({ component: () => children });
  const match = createRoute({ getParentRoute: () => root, path: "$" });
  const router = createRouter({
    routeTree: root.addChildren([match]),
    history: createMemoryHistory({ initialEntries: [pathname] }),
  });
  render(<RouterProvider router={router} />);
}

async function expectPlainLabel(label: string) {
  const entry = (await screen.findByText(label)).closest(".entity-link");
  expect(entry?.tagName).toBe("SPAN");
  expect(entry?.hasAttribute("href")).toBe(false);
  expect(entry?.hasAttribute("tabindex")).toBe(false);
}

describe("Entity links", () => {
  it("uses one named anchor for the person and their decorative avatar", async () => {
    renderLinks(
      <PersonLink
        person={person}
        viewer={{ me: user, settings: publicSettings }}
        avatarSize={24}
        showLogin
      />,
    );
    const link = await screen.findByRole("link", { name: person.fullName });
    expect(link.getAttribute("href")).toBe(`/people/${person.id}`);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const description = link.getAttribute("aria-describedby");
    expect(description && document.getElementById(description)?.textContent).toBe(person.login);
  });

  it.each([
    { settings: privateSettings },
    { settings: { ...publicSettings, requestVisibility: "participants" } },
    { settings: { ...publicSettings, accessVisibility: "owners_admins" } },
    {},
  ] satisfies Pick<EntityLinkViewer, "settings">[])(
    "keeps another person's name plain without both public settings (%j)",
    async (viewer) => {
      renderLinks(<PersonLink person={person} viewer={{ me: owner, ...viewer }} avatarSize={24} />);
      await expectPlainLabel(person.fullName);
      expect(screen.queryByRole("link")).toBeNull();
    },
  );

  it.each([admin, user])("allows an admin or the person themselves in private", async (me) => {
    const target = me.role === "admin" ? person : me.person;
    renderLinks(<PersonLink person={target} viewer={{ me, settings: privateSettings }} />);
    const link = await screen.findByRole("link", { name: target.fullName });
    expect(link.getAttribute("href")).toBe(`/people/${target.id}`);
  });

  it.each([
    { pathname: `/people/${person.id}/`, personId: person.id, resourceId: undefined },
    { pathname: "/catalog/10", resourceId: resource.id, personId: undefined },
  ])("keeps the current entity and unknown IDs plain ($pathname)", async (testCase) => {
    const viewer = { me: admin };
    renderLinks(
      <>
        <PersonLink person={{ ...person, id: testCase.personId }} viewer={viewer} rowLink />
        <ResourceLink resource={{ ...resource, id: testCase.resourceId }} viewer={viewer} />
      </>,
      testCase.pathname,
    );
    await expectPlainLabel(person.fullName);
    await expectPlainLabel(resource.name);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it.each([user, owner])(
    "keeps system and admin catalog destinations plain for a non-admin",
    async (me) => {
      renderLinks(
        <>
          <SystemLink system={system} viewer={{ me }} />
          <ResourceLink resource={resource} viewer={{ me }} admin />
        </>,
      );
      await expectPlainLabel(system.name);
      await expectPlainLabel(resource.name);
    },
  );

  it("links to system and admin catalog destinations for an admin", async () => {
    renderLinks(
      <>
        <SystemLink system={system} viewer={{ me: admin }} />
        <ResourceLink resource={resource} viewer={{ me: admin }} admin />
      </>,
    );
    expect((await screen.findByRole("link", { name: system.name })).getAttribute("href")).toBe(
      "/systems/grafana",
    );
    expect(screen.getByRole("link", { name: resource.name }).getAttribute("href")).toBe(
      "/admin/catalog/10",
    );
  });

  it("keeps a private request plain for a non-participant", async () => {
    renderLinks(
      <RequestLink id={214} label="#0214" viewer={{ me: user, settings: privateSettings }} />,
    );
    await expectPlainLabel("#0214");
  });

  it.each([
    { me: user, settings: publicSettings, isParticipant: false },
    { me: user, settings: privateSettings, isParticipant: true },
    { me: admin, settings: privateSettings, isParticipant: false },
  ])("links to a request when the viewer may read it", async ({ isParticipant, ...viewer }) => {
    renderLinks(
      <RequestLink id={214} label="#0214" viewer={viewer} isParticipant={isParticipant} />,
    );
    expect((await screen.findByRole("link", { name: "#0214" })).getAttribute("href")).toBe(
      "/requests/214",
    );
  });
});
