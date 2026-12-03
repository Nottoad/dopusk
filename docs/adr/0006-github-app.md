# ADR-0006: GitHub App for Organization and Team Snapshots

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

dopusk needs to observe direct GitHub organization and team membership,
including pending invitations. A personal access token ties the connection
to a GitHub user and inherits that user's organization access.

## Decision

1. **One GitHub App installation per configured organization.** Create a GitHub App
   with the organization **Members: read** permission and install it on the target
   organization. Set the organization login and the app's client ID (or numeric
   app ID) in the connection. The worker discovers the installation for that
   organization and checks an explicitly configured installation ID against it.
   [Finding the installation ID](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation)
2. **Worker-only signing key.** Store the GitHub-generated RSA private key (PEM)
   in the installation's secret store and expose it to the worker through
   `privateKeyEnv`. The worker signs an RS256 JWT with WebCrypto and requests an
   installation token limited to **Members: read**. It caches the token in memory
   and refreshes it before expiry. Rotate the key by replacing the worker secret,
   restarting the worker, checking the connection and retiring the previous key.
   [Signing GitHub App JWTs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app)
3. **Scoped direct snapshots.** The connector reads organization members, including
   owners, and direct members of the configured teams. Omit `scope.teams` to
   include all teams or set it to an empty list to include none. Set `scope.org`
   to `false` to exclude the organization membership object while keeping the
   organization's account directory. The worker rejects member reads outside
   this scope before obtaining an installation token. It records pending
   invitations with the role GitHub confirms and uses the invitation ID in the
   snapshot when the user ID is unavailable.
   [Team member REST API](https://docs.github.com/en/rest/teams/members)
4. **Retry transient errors.** GitHub rate limits, server errors and transport
   failures are retryable. The rate-limit error carries the wait based on
   `Retry-After` or the primary limit's reset time when provided.
   [GitHub REST API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

## Consequences

GitHub is available for observation in this slice. Set the system's
reconciliation ceiling to `observe`. Membership mutations, repository
collaborators and SAML account linking are follow-up work. Repository
Administration permission would allow deleting repositories, so this slice
uses only organization membership endpoints and needs no repository
Administration permission.
