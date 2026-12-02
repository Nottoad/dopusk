import type { Messages } from "./types.ts";

export const en = {
  locale: "en",
  path: "/",
  ogLocale: "en_US",
  languageName: "English",
  meta: {
    title: "dopusk — self-hosted access lifecycle for engineering teams",
    description:
      "Self-hosted access lifecycle for engineering teams: request, approve, grant and revoke access on time, with reconciliation and an append-only audit log.",
  },
  skip: "Skip to content",
  nav: {
    label: "Sections",
    how: "How it works",
    features: "Features",
    connectors: "Connectors",
    runs: "Architecture",
    install: "Install",
    docs: "Docs",
    github: "GitHub",
  },
  hero: {
    eyebrow: "Self-hosted · Apache-2.0",
    title: "Access granted and revoked on time",
    lead: "Self-hosted access lifecycle for engineering teams: request, approve, grant and revoke on time, with an append-only audit log.",
    primary: "Run local stand",
    secondary: "View on GitHub",
    status: "Early development · no release yet · zero telemetry",
    artLabel:
      "Diagram of the dopusk lifecycle: access catalog request, two-step approval gate, key grant, timed expiry and modular target system connectors.",
    imageAlt:
      "dopusk web panel showing the access catalog, pending approval requests and drift reconciliation",
  },
  how: {
    eyebrow: "Lifecycle",
    title: "Four steps from request to revocation",
    lead: "One catalog records who holds which access, until when and who approved it.",
    steps: [
      {
        icon: "grid",
        title: "Request",
        text: "Pick access in the catalog, set a duration and add a justification. One request carries several items.",
      },
      {
        icon: "checkSquare",
        title: "Approve",
        text: "Owners decide in one or two steps. Nobody can approve their own request.",
      },
      {
        icon: "key",
        title: "Grant",
        text: "The worker applies approved changes in target systems through idempotent connectors.",
      },
      {
        icon: "clock",
        title: "Revoke on time",
        text: "Timed access expires on its date, or revokes all at once during offboarding.",
      },
    ],
  },
  panel: {
    eyebrow: "Web panel",
    title: "Clear for requesters, approvers and admins",
    lead: "Built-in English and Russian interface with light and dark themes.",
    switcherLabel: "Panel screens",
    screens: [
      {
        id: "catalog",
        icon: "grid",
        label: "Access catalog",
        caption: "Browse entitlements with owners and durations, and build a multi-item request.",
        src: "docs/screens/03-catalog.png",
        alt: "dopusk web panel: access catalog table with system filters, duration rules and an open request cart",
      },
      {
        id: "person",
        icon: "users",
        label: "Person & history",
        caption:
          "Inspect active grants, remaining expiry terms and who approved each item in one place.",
        src: "docs/screens/10-person-detail.png",
        alt: "dopusk web panel: person card showing active access, expiry progress bar and recent approval activity",
      },
      {
        id: "drift",
        icon: "gitCompare",
        label: "Reconciliation",
        caption: "Compare target systems against dopusk and surface every extra or missing grant.",
        src: "docs/screens/15-drift.png",
        alt: "dopusk web panel: reconciliation screen listing detected drift items and system enforcement mode",
      },
    ],
  },
  features: {
    eyebrow: "Capabilities",
    title: "Built for day-two operations",
    lead: "Keep target systems aligned without sitting in the sign-in path of your tools.",
    cards: [
      {
        icon: "grid",
        title: "Access catalog",
        text: "Model systems, owners, approval classes and expiry rules in one place. Request for yourself or a teammate.",
      },
      {
        icon: "checkSquare",
        title: "One or two approvals",
        text: "Privileged access can require two decisions from different people, with email and messenger notifications.",
      },
      {
        icon: "logOut",
        title: "Expiry & offboarding",
        text: "Reminders let holders extend or give up access before expiry. Offboarding revokes every grant in one operation.",
      },
      {
        icon: "gitCompare",
        title: "Drift reconciliation",
        text: "Scheduled checks compare target systems with dopusk. Record drift in observe mode or fix it in enforce mode.",
      },
      {
        icon: "fileText",
        title: "Append-only audit",
        text: "Every decision, grant and revocation writes in the same transaction and is protected by database roles and a trigger.",
      },
      {
        icon: "server",
        title: "Never in the sign-in path",
        text: "If dopusk is down, granted access keeps working. Connector secrets stay isolated in the worker process.",
      },
    ],
  },
  connectors: {
    eyebrow: "Connectors",
    title: "Start with today’s systems, extend to yours",
    lead: "Two connectors ship today; the connector kit isolates target integrations from the core lifecycle.",
    items: [
      {
        kind: "keycloak",
        title: "Keycloak",
        badge: "Available",
        text: "Groups, group roles, membership and accounts. OIDC sign-in requires Keycloak 26.8.2 or newer.",
      },
      {
        kind: "gitlab",
        title: "GitLab",
        badge: "Available",
        text: "Project and group members with expiry dates, plus user provisioning.",
      },
      {
        kind: "kit",
        title: "Connector kit",
        badge: "Extensible",
        text: "Write idempotent connectors for additional systems without touching request, approval or audit logic.",
      },
    ],
  },
  runs: {
    eyebrow: "Architecture",
    title: "One image, one PostgreSQL database",
    lead: "Run `api`, `worker` and `migrate` from a single container image with strict secret isolation.",
    arch: {
      ariaLabel:
        "Architecture diagram: Browser connects to dopusk api over HTTPS. dopusk api uses IdP over OIDC for sign-in only and connects to PostgreSQL over SQL. dopusk worker connects to PostgreSQL over SQL, holds connector secrets, manages target systems via connectors such as Keycloak and GitLab, and sends email or messenger notifications.",
      https: "HTTPS",
      sql: "SQL",
      oidc: "OIDC",
      browser: "Browser",
      browserSub: "web panel",
      api: "dopusk api",
      apiSub: "API & panel",
      idp: "IdP",
      idpSub: "sign-in only",
      db: "PostgreSQL",
      dbSub: "state · audit · queue",
      dbNote: "no secrets",
      worker: "dopusk worker",
      workerSub: "holds secrets",
      systems: "Target systems",
      systemsSub: "via connectors",
      systemsExamples: "e.g. Keycloak, GitLab",
      notify: "Notifications",
      notifySub: "email, messenger",
    },
    facts: [
      "`api` and `worker` communicate only through PostgreSQL.",
      "Only `worker` reaches external systems and holds connector secrets; the database holds none.",
      "State change, audit entry and outbox job commit in one transaction.",
    ],
    link: { label: "Read the architecture guide", path: "docs/ARCHITECTURE.md" },
  },
  install: {
    eyebrow: "Get started",
    title: "Run dopusk on your own infrastructure",
    lead: "Try the full local stand in Docker Compose in a few minutes, or deploy on Kubernetes or a single host.",
    standHeader: "local stand · Bun 1.4 + Docker Compose v2",
    standNote:
      "Starts PostgreSQL, a test identity realm, a mail catcher and a stub target system on 127.0.0.1.",
    standCta: "Quick start guide",
    standLink: { label: "Quick start guide", path: "README.md#quick-start" },
    githubCta: "View on GitHub",
    options: [
      {
        icon: "server",
        title: "Kubernetes",
        text: "Helm chart and container image on GHCR, referencing existing Secrets rather than inline values.",
        link: { label: "Installation guide", path: "docs/INSTALL.md" },
      },
      {
        icon: "terminal",
        title: "Docker Compose",
        text: "All processes on one host with endpoints and secrets configured in a single file.",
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
