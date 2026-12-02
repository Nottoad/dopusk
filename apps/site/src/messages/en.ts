import type { Messages } from "./types.ts";

export const en = {
  locale: "en",
  path: "/",
  ogLocale: "en_US",
  languageName: "English",
  meta: {
    title: "dopusk — access lifecycle management for engineering teams",
    description:
      "Self-hosted access lifecycle service for Keycloak and GitLab: request, approval, automatic grant, expiry, revocation, offboarding, reconciliation, audit log.",
  },
  skip: "Skip to content",
  nav: {
    label: "Sections",
    features: "Features",
    runs: "How it runs",
    install: "Install",
    docs: "Documentation",
    github: "GitHub",
  },
  hero: {
    title: "Access that is requested, approved, granted and revoked on time",
    lead: "dopusk is a self-hosted access lifecycle service for engineering teams. One catalog records who should have which access, until when and who approved it. Connectors bring Keycloak and GitLab to that state.",
    primary: "Run the local stand",
    secondary: "View on GitHub",
    status: "Apache-2.0 · self-hosted · early development: no release yet",
    imageAlt:
      "dopusk web panel: an access request awaiting approval, the access catalog and the reconciliation report",
  },
  why: {
    title: "Why dopusk",
    items: [
      {
        title: "Access is handed out by hand",
        text: "In teams of a few dozen people, access comes from a chat message, a group in the IdP, a member added in GitLab. Nobody remembers to take it back.",
      },
      {
        title: "One source of truth",
        text: "dopusk records who should have which access, until when and who approved it, and brings the target systems to that state.",
      },
      {
        title: "Never in the sign-in path",
        text: "If dopusk is down, granted access keeps working. Your tools sign in through the IdP as before.",
      },
    ],
  },
  lifecycle: {
    title: "One lifecycle, six steps",
    steps: [
      {
        title: "Request",
        text: "Choose access in the catalog, set the duration, add a justification. One request carries several items.",
      },
      {
        title: "Approval",
        text: "The owner decides in one or two steps. Nobody approves their own request.",
      },
      {
        title: "Grant",
        text: "The worker adds the group or the member through a connector, automatically.",
      },
      {
        title: "Expiry or extension",
        text: "Access with a duration ends on its date. The holder gets a reminder and can extend it.",
      },
      {
        title: "Revocation",
        text: "An owner or an admin revokes access, or the holder gives it up. The connector removes it in the system.",
      },
      {
        title: "Offboarding",
        text: "One operation disables the accounts of a person and revokes all access they hold.",
      },
    ],
  },
  features: {
    title: "Features",
    groups: [
      {
        title: "Request and approve",
        points: [
          "Access catalog: systems and access with owners, approval classes and expiry rules.",
          "Multi-item requests, for yourself or for someone else.",
          "One or two approval steps. Privileged access can take two, by different people.",
          "Notifications by email and in a messenger, each with one link to the decision.",
        ],
      },
      {
        title: "Expire, extend, offboard",
        points: [
          "Grant and revoke run through connectors, automatically. Expiry, when set, is strict.",
          "Reminders before expiry. The holder extends access or gives it up.",
          "Onboarding creates the account once the first item is approved.",
          "Offboarding disables the accounts and revokes all access in one operation.",
        ],
      },
      {
        title: "Reconcile and audit",
        points: [
          "dopusk is the source of truth. Reconciliation compares it with each system.",
          "Observe mode records drift. Enforce mode removes extra access and grants missing access again.",
          "Append-only audit log, enforced by database roles and a trigger.",
          "Prometheus metrics, alert rules and a Grafana dashboard ship with the chart.",
        ],
      },
    ],
  },
  connectors: {
    title: "Connectors",
    items: [
      {
        title: "Keycloak",
        text: "Groups, group roles, membership, accounts. Sign-in needs Keycloak 26.8.2 or newer.",
      },
      { title: "GitLab", text: "Members with expiry, users." },
      {
        title: "Connector kit",
        text: "Add your own systems. Connectors are idempotent; errors are retryable or permanent.",
      },
    ],
  },
  runs: {
    title: "How it runs",
    lead: "One image, one PostgreSQL database, one entry point: `dopusk <command>`",
    diagram: [
      " browser --HTTPS--> api --SQL--> PostgreSQL <--SQL-- worker --> IdP (accounts, groups)",
      "                     |                                 +------> GitLab",
      "                     +-OIDC--> IdP (sign-in only)      +------> messenger",
    ].join("\n"),
    diagramLabel:
      "The browser reaches api over HTTPS. api and worker each connect to PostgreSQL. api uses the IdP for sign-in only. worker manages accounts and groups in the IdP, members in GitLab and messenger notifications.",
    facts: [
      "`api` and `worker` talk only through the database.",
      "Only `worker` reaches external systems and holds connector secrets. The database stores no secrets.",
      "State change, audit record and job are written in one transaction.",
    ],
    link: { label: "Architecture", path: "docs/ARCHITECTURE.md" },
  },
  install: {
    title: "Install",
    stand: {
      title: "Local stand",
      text: "Needs Bun 1.4 and Docker with Compose v2. The stand runs PostgreSQL, a Keycloak test realm, a mail catcher and a GitLab stub.",
      link: { label: "Quick start", path: "README.md#quick-start" },
    },
    options: [
      {
        title: "Kubernetes",
        text: "One Helm chart and one image on GHCR. The chart takes references to existing Secrets, not secret values. No release is tagged yet: the chart is published with the first one.",
        link: { label: "Installation guide", path: "docs/INSTALL.md" },
      },
      {
        title: "Docker Compose",
        text: "The same three processes on one host, with the addresses and the secrets of the installation in one file.",
        link: { label: "Compose on one host", path: "deploy/compose/minimal/README.md" },
      },
    ],
  },
  docs: {
    title: "Documentation",
    groups: [
      { title: "Use", links: [{ label: "User guide", path: "docs/USER.md" }] },
      {
        title: "Operate",
        links: [
          { label: "Administrator guide", path: "docs/ADMIN.md" },
          { label: "Installation", path: "docs/INSTALL.md" },
          { label: "Adoption", path: "docs/ADOPTION.md" },
          { label: "Runbooks", path: "docs/runbooks/" },
        ],
      },
      {
        title: "Develop",
        links: [
          { label: "Architecture", path: "docs/ARCHITECTURE.md" },
          { label: "API", path: "docs/API.md" },
          { label: "Contributing", path: "CONTRIBUTING.md" },
        ],
      },
    ],
  },
  footer: {
    license: "Apache License 2.0",
    copyright: "© 2026 Nikolai Markov and the dopusk contributors",
    github: "GitHub",
    security: "Security",
    privacy: "No cookies, no analytics, no third-party requests",
  },
  notFound: {
    title: "Page not found",
    text: "There is no page at this address.",
    home: "Go to the home page",
  },
} satisfies Messages;
