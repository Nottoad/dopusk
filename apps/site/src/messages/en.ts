import type { Messages } from "./types.ts";

export const en = {
  locale: "en",
  path: "/",
  ogLocale: "en_US",
  languageName: "English",
  meta: {
    title: "dopusk — self-hosted access lifecycle for engineering teams",
    description:
      "Self-hosted access lifecycle for engineering teams: request, approve, grant and revoke access on time, with drift reconciliation and an append-only audit log.",
  },
  skip: "Skip to content",
  nav: {
    label: "Sections",
    screens: "Panel",
    features: "Features",
    connectors: "Connectors",
    runs: "Architecture",
    install: "Install",
    github: "GitHub",
  },
  hero: {
    eyebrow: "Self-hosted · Apache-2.0",
    title: "Access granted and revoked on time",
    lead: "Self-hosted access lifecycle for engineering teams: request, approve, grant and revoke on time, with an append-only audit log.",
    primary: "Install dopusk",
    secondary: "View on GitHub",
    status: "Open source · Apache-2.0 · zero telemetry",
    artLabel:
      "The dopusk access lifecycle as a dial: request, approval, grant, a term that ends on time, and reconciliation that keeps connected systems in line with the catalog.",
    imageAlt:
      "dopusk web panel showing the access catalog, pending approval requests and drift reconciliation",
    stepsLabel: "Access lifecycle stages",
    steps: [
      {
        title: "Request",
        text: "Pick access, duration and reason in one catalog.",
      },
      {
        title: "Approve",
        text: "Owners decide in one or two steps.",
      },
      {
        title: "Grant",
        text: "Applied automatically in connected systems.",
      },
      {
        title: "Revoke on time",
        text: "Removed when the term ends or on offboarding.",
      },
    ],
  },
  panel: {
    eyebrow: "Web panel",
    title: "Every workflow in one calm interface",
    lead: "Switch between screens to inspect catalog requests, approvals, offboarding, drift reconciliation and the audit log.",
    switcherLabel: "Panel screens",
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
        id: "approvals",
        icon: "checkSquare",
        label: "Approvals",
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
      {
        id: "person",
        icon: "users",
        label: "People & offboarding",
        caption:
          "View all active grants and history for a teammate, and disable accounts with full revocation in one flow.",
        file: "person.png",
        alt: "dopusk web panel: person card with active grants, activity timeline and offboarding action",
      },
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
  features: {
    eyebrow: "Capabilities",
    title: "Built for day-two operations",
    lead: "Keep target systems aligned without sitting in the SSO sign-in path of your tools.",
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
        title: "Out of the SSO path",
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
    eyebrow: "Install",
    title: "Self-hosted: run dopusk anywhere",
    lead: "Choose a deployment path — from a local stand to production on Docker Compose or Kubernetes.",
    switcherLabel: "Deployment options",
    methods: [
      {
        id: "stand",
        icon: "terminal",
        label: "Local stand",
        summary:
          "Full local stand on localhost with PostgreSQL, test IdP, mail catcher and stub connector.",
        commands: [
          "git clone https://github.com/Nottoad/dopusk.git",
          "cd dopusk && bun install",
          "bun run stand:up",
          "bun run stand:seed",
        ],
        link: { label: "Quick start guide", path: "README.md#quick-start" },
      },
      {
        id: "compose",
        icon: "server",
        label: "Docker Compose",
        summary:
          "Single-host deployment with PostgreSQL, `migrate`, `api` and `worker`. Fill every placeholder and secret in `.env` before validating and starting.",
        commands: [
          "cd deploy/compose/minimal",
          "[ -e .env ] || install -m 600 .env.example .env",
          "# edit .env: set DOPUSK_VERSION, URLs and secrets",
          "docker compose config -q && docker compose up -d",
        ],
        link: { label: "Docker Compose guide", path: "deploy/compose/minimal/README.md" },
      },
      {
        id: "k8s",
        icon: "settings",
        label: "Kubernetes",
        summary:
          "Helm chart and container image on GHCR referencing existing Kubernetes Secrets and NetworkPolicies.",
        commands: [
          "helm upgrade --install dopusk oci://ghcr.io/nottoad/charts/dopusk \\",
          "  --namespace dopusk --create-namespace \\",
          "  -f values.yaml",
        ],
        link: { label: "Kubernetes installation guide", path: "docs/INSTALL.md" },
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
