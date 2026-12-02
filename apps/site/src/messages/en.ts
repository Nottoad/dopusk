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
    screens: "Panel",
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
    status: "Open source · Apache-2.0 · zero telemetry",
    artLabel:
      "The dopusk access lifecycle as a dial: request, approval, grant, a term that ends on time, and reconciliation that keeps connected systems in line with the catalog.",
    imageAlt:
      "dopusk web panel showing the access catalog, pending approval requests and drift reconciliation",
  },
  how: {
    eyebrow: "Lifecycle",
    title: "Four steps from request to revocation",
    lead: "One catalog records who holds which access, until when and who approved it.",
    steps: [
      {
        art: "request",
        title: "Request",
        text: "Pick access in the catalog, set a duration and add a justification. One request carries several items.",
      },
      {
        art: "approve",
        title: "Approve",
        text: "Owners decide in one or two steps. Nobody can approve their own request.",
      },
      {
        art: "grant",
        title: "Grant",
        text: "The worker applies approved changes in target systems through idempotent connectors.",
      },
      {
        art: "revoke",
        title: "Revoke on time",
        text: "Timed access expires on its date, or revokes all at once during offboarding.",
      },
    ],
  },
  showcases: {
    request: {
      id: "panel",
      eyebrow: "Web panel · Request",
      title: "One catalog to browse, request and track access",
      lead: "Built-in English and Russian interface with light and dark themes.",
      switcherLabel: "Catalog and access screens",
      screens: [
        {
          id: "catalog",
          icon: "grid",
          label: "Access catalog",
          caption:
            "Browse entitlements with owners and durations, and assemble a multi-item request in the side cart.",
          file: "catalog.png",
          alt: "dopusk web panel: access catalog table with system filters, duration rules and an open request cart",
        },
        {
          id: "my-access",
          icon: "key",
          label: "My access",
          caption:
            "See active grants, remaining expiry terms and one-click options to extend or give up access.",
          file: "my-access.png",
          alt: "dopusk web panel: My access screen showing active grants and expiry progress bars",
        },
        {
          id: "resource",
          icon: "fileText",
          label: "Access card",
          caption:
            "Inspect who currently holds an entitlement, its approval rules, owners and reconciliation mode.",
          file: "resource.png",
          alt: "dopusk web panel: access card with current holders, properties and inherited system owners",
        },
      ],
    },
    approve: {
      id: "approvals",
      eyebrow: "Web panel · Decisions & people",
      title: "Clear approvals and single-action offboarding",
      lead: "Owners decide in one queue, track per-item delivery and revoke every grant when someone leaves.",
      switcherLabel: "Approvals and people screens",
      screens: [
        {
          id: "approvals",
          icon: "checkSquare",
          label: "Approval queue",
          caption:
            "Review pending requests grouped by requester, with batch decisions and strict separation of duties.",
          file: "approvals.png",
          alt: "dopusk web panel: approval queue listing items awaiting a decision",
        },
        {
          id: "request",
          icon: "inbox",
          label: "Request detail",
          caption:
            "Track every item’s approval step, provisioning stage and chronological activity in one card.",
          file: "request.png",
          alt: "dopusk web panel: request detail showing pending approval steps, progress bars and activity",
        },
        {
          id: "person",
          icon: "users",
          label: "People & offboarding",
          caption:
            "View all active grants and history for a teammate, and disable accounts with full revocation in one flow.",
          file: "person.png",
          alt: "dopusk web panel: person card with active grants, activity timeline and offboarding action",
        },
      ],
    },
    control: {
      id: "control",
      eyebrow: "Web panel · Governance",
      title: "Spot drift early and verify every change",
      lead: "Scheduled reconciliation surfaces manual changes, backed by a database-enforced audit log.",
      switcherLabel: "Reconciliation and audit screens",
      screens: [
        {
          id: "drift",
          icon: "gitCompare",
          label: "Reconciliation",
          caption:
            "Compare target systems against dopusk and accept, link or enforce extra and missing grants.",
          file: "drift.png",
          alt: "dopusk web panel: reconciliation screen showing detected drift items and system mode",
        },
        {
          id: "audit",
          icon: "fileText",
          label: "Audit log",
          caption:
            "Filter every request, decision, grant, revocation and setting change in an append-only ledger.",
          file: "audit.png",
          alt: "dopusk web panel: filterable append-only audit log table",
        },
      ],
    },
  },
  features: {
    eyebrow: "Capabilities",
    title: "Built for day-two operations",
    lead: "Keep target systems aligned without sitting in the sign-in path of your tools.",
    cards: [
      {
        art: "catalog",
        title: "Access catalog",
        text: "Model systems, owners, approval classes and expiry rules in one place. Request for yourself or a teammate.",
      },
      {
        art: "approvals",
        title: "One or two approvals",
        text: "Privileged access can require two decisions from different people, with email and messenger notifications.",
      },
      {
        art: "expiry",
        title: "Expiry & offboarding",
        text: "Reminders let holders extend or give up access before expiry. Offboarding revokes every grant in one operation.",
      },
      {
        art: "drift",
        title: "Drift reconciliation",
        text: "Scheduled checks compare target systems with dopusk. Record drift in observe mode or fix it in enforce mode.",
      },
      {
        art: "audit",
        title: "Append-only audit",
        text: "Every decision, grant and revocation writes in the same transaction and is protected by database roles and a trigger.",
      },
      {
        art: "isolated",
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
        text: "Groups, group roles, membership, accounts and OIDC sign-in.",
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
    standHeader: "local stand · Bun + Docker Compose",
    standNote:
      "Starts PostgreSQL, a test identity realm, a mail catcher and a stub target system on localhost.",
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
    copyright: "© {year} Nikolai Markov, contributors and Nottoad",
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
