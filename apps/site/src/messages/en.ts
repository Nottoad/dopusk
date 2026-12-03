import type { Messages } from "./types.ts";

export const en = {
  locale: "en",
  path: "/",
  ogLocale: "en_US",
  ogImage: "og.png",
  languageName: "English",
  meta: {
    title: "dopusk — self-hosted access management (open source IGA)",
    description:
      "Keycloak and GitLab access lifecycle: access requests and approvals, automatic grant, expiry revocation, drift reconciliation and append-only audit log.",
  },
  skip: "Skip to content",
  nav: {
    label: "Sections",
    screens: "Panel",
    features: "Features",
    connectors: "Connectors",
    runs: "Architecture",
    install: "Install",
    setup: "Setup",
    star: "Star on GitHub",
  },
  hero: {
    eyebrow: "Self-hosted · Apache-2.0",
    title: "Access granted and revoked on time",
    lead: "Self-hosted access lifecycle for engineering teams: request, approve, grant and revoke on time, with an append-only audit log.",
    primary: "Install dopusk",
    secondary: "View on GitHub",
    demo: "Try the demo",
    status: "Open source · Apache-2.0 · zero telemetry",
    artLabel:
      "The dopusk access lifecycle as a dial: request, approval, grant, a term that ends on time, and reconciliation that keeps connected systems in line with the catalog.",
    imageAlt:
      "dopusk: Access granted and revoked on time. Web panel: a request for two access items awaiting approval",
    stations: ["Request", "Approve", "Grant", "Revoke", "Reconcile"],
  },
  panel: {
    eyebrow: "Web panel",
    title: "Every workflow in one calm interface",
    lead: "Switch between screens to inspect catalog requests, approvals, offboarding, drift reconciliation and the audit log.",
    switcherLabel: "Who uses the panel",
    groups: [
      {
        id: "employees",
        icon: "key",
        label: "Employees",
        hint: "Request access and keep track of its term",
        screens: [
          {
            id: "catalog",
            label: "Access catalog",
            caption: "Access with owners and durations; one request can hold several items.",
            file: "catalog.png",
            alt: "dopusk web panel: access catalog table with system filters and access items",
          },
          {
            id: "my-access",
            label: "My access",
            caption: "Active grants with their terms: extend or give up access before it ends.",
            file: "my-access.png",
            alt: "dopusk web panel: My access screen showing active grants and expiry progress bars",
          },
        ],
      },
      {
        id: "owners",
        icon: "checkSquare",
        label: "Owners",
        hint: "Approve requests and see who holds what",
        screens: [
          {
            id: "approvals",
            label: "Approvals",
            caption:
              "Pending requests grouped by requester, batch decisions, separation of duties.",
            file: "approvals.png",
            alt: "dopusk web panel: approval queue listing items awaiting a decision",
          },
          {
            id: "request",
            label: "Request detail",
            caption: "Each item’s approval step, provisioning stage and activity in one card.",
            file: "request.png",
            alt: "dopusk web panel: request detail showing pending approval steps, progress bars and activity",
          },
          {
            id: "resource",
            label: "Access card",
            caption:
              "Who holds an access item, its approval rules, owners and reconciliation mode.",
            file: "resource.png",
            alt: "dopusk web panel: access card with current holders, properties and inherited system owners",
          },
        ],
      },
      {
        id: "admins",
        icon: "settings",
        label: "Admins",
        hint: "Reconcile systems, audit and offboard",
        screens: [
          {
            id: "drift",
            label: "Reconciliation",
            caption: "Extra and missing grants in target systems: accept, link or enforce.",
            file: "drift.png",
            alt: "dopusk web panel: reconciliation screen showing detected drift items and system mode",
          },
          {
            id: "audit",
            label: "Audit log",
            caption: "Every request, decision, grant, revocation and setting change, append-only.",
            file: "audit.png",
            alt: "dopusk web panel: filterable append-only audit log table",
          },
          {
            id: "person",
            label: "People & offboarding",
            caption:
              "A teammate’s grants and history; offboarding revokes every grant in one flow.",
            file: "person.png",
            alt: "dopusk web panel: person card with active grants, activity timeline and offboarding action",
          },
        ],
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
          "Single-host deployment with PostgreSQL, `migrate`, `api` and `worker`. Set the image version and secrets in `.env`, and the URLs and client IDs in `config.yaml`.",
        commands: [
          "cd deploy/compose/minimal",
          "[ -e .env ] || install -m 600 .env.example .env",
          "[ -e config.yaml ] || install -m 644 config.example.yaml config.yaml",
          "# edit .env and config.yaml before starting",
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
  setup: {
    eyebrow: "Initial setup",
    title: "Four steps from install to the first request",
    lead: "A wizard in the panel walks the first admin through the configuration. Any step can be skipped and revisited later.",
    steps: [
      {
        title: "Sign-in and language",
        text: "Choose who can sign in for the first time and the default language.",
      },
      {
        title: "Systems",
        text: "Check each connection and take the first snapshot. The systems are not changed.",
      },
      {
        title: "Import",
        text: "Turn groups from the snapshot into access items. Their members can sign in by invitation.",
      },
      {
        title: "People and owners",
        text: "Add a second admin, so nobody approves their own request, and name system owners.",
      },
    ],
    result: {
      title: "Then: the first request",
      text: "The summary shows what is still open. An employee picks access in the catalog, the owner approves, and dopusk grants it and removes it on schedule.",
    },
    screen: {
      label: "Initial setup",
      alt: "dopusk web panel: initial setup wizard with four completed steps and a summary of what is set up",
    },
    link: { label: "Initial setup guide", path: "docs/ADMIN.md#initial-setup" },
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
