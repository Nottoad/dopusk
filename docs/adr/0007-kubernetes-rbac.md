# ADR-0007: Kubernetes Namespace Access Through RoleBindings

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

dopusk needs to observe namespace access and provision and revoke it for
individual Kubernetes users. The cluster authenticates those users through OIDC.
dopusk approves access, keeps its expiry and reconciles the observed membership
with active grants.

## Decision

1. **One namespace per catalog item.** A system represents a cluster. Its
   connection specifies an explicit namespace allowlist, additional denied
   namespaces and an ordered ladder of one to six ClusterRoles. The default
   ladder is `view`, `edit`, `admin`. A catalog item identifies the namespace as
   `ns:<name>` and sets a default and optional maximum level from that ladder.
   The administrator orders custom roles by privilege. The connector enforces
   the configured namespace scope, role ladder and protected subjects. It excludes
   every namespace with a `kube-` prefix and grants access only within namespaces.
   Core enforces each catalog item's current level range at submission and before
   applying a grant through `sync_grant`.
2. **One RoleBinding per namespace and OIDC user.** Match the cluster's OIDC
   username mapping to the same identity provider used for dopusk sign-in.
   Configure a nonempty prefix outside `system:` and use the user's `sub`
   claim by default. An installation can choose `email` when the cluster
   verifies that claim. Use `kubectl auth whoami` to confirm that the cluster's
   username matches the expected subject. Kubernetes compares subjects
   case-sensitively. A change to the email or its case changes the subject.
   The derived account represents that subject without creating a Kubernetes user.
3. **Ownership of bindings.** Each managed binding names one `User` and one
   ClusterRole from the ladder. Its deterministic name includes the level
   and a hash of the subject. It carries the `app.kubernetes.io/managed-by:
   dopusk` label along with the subject hash and level. A level change creates
   the replacement before deleting the previous binding because `roleRef` is
   immutable. Existing direct user bindings on ladder roles appear in the
   snapshot even when another manager owns them. Revocation removes dopusk's
   bindings and reports a failure if another direct binding still grants a
   ladder role to the same user. Group bindings on ladder roles appear as
   namespace metadata. Reconciliation covers direct user access that matches
   the configured prefix and excludes protected subjects.
   [Kubernetes RBAC](https://kubernetes.io/docs/reference/access-authn-authz/rbac/)
4. **Least-privilege service account and admission policy.** Give the worker
   `get` on configured namespace and ClusterRole names. Within each allowed
   namespace, grant `get`, `list`, `create` and `delete` for RoleBindings, and
   `bind` on the named ladder ClusterRoles. Keep writes scoped to explicit
   namespace RoleBindings and keep `cluster-admin` outside the ladder. Use a
   ValidatingAdmissionPolicy to restrict service account creates and deletes
   to dopusk-owned bindings with an approved role and subject. Validate
   `oldObject` for deletes. The connection check reads named objects and uses
   self-reviews to report missing or excessive RBAC permissions. If a
   SelfSubjectRulesReview is incomplete or reports an evaluation error, the
   connector checks each required permission with SelfSubjectAccessReview.
   Verify admission separately on a test cluster.
   [SelfSubjectRulesReview](https://kubernetes.io/docs/reference/kubernetes-api/definitions/self-subject-rules-review-v1-authorization/)
   [Validating Admission Policy](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/)
5. **Thin HTTP client.** Use Bun's `fetch` with TLS verification and an optional
   public cluster CA. The worker receives the service account bearer token via
   `tokenEnv`. Use manual redirects and exclude response bodies and credentials
   from connector errors. Read a token's expiry claim for rotation alerts.
   Use bounded requests, validated response shapes and Kubernetes pagination
   for namespaced RoleBinding lists. The small API surface fits the existing
   HTTP and Zod stack. A Kubernetes SDK would add an additional HTTP stack and
   transitive dependencies.

## Consequences

Set the reconciliation ceiling to `observe` for the first rollout. A namespace
recreated under the same name matches the same catalog item. Grant expiry
depends on the worker deleting its binding. Already open streams such as
`exec`, `port-forward` and `watch` can outlive revocation. A user with `edit`
can read Secrets or start workloads with namespace service accounts. A user
with `admin` can delegate access within the namespace. Credentials and
independent bindings obtained before revocation can retain access.

Without the admission policy, a compromised worker can delete existing
RoleBindings in managed namespaces. The connector observes direct users on
ladder roles. Other RBAC roles, external group membership and cluster-wide
grants can independently grant permissions. Verify the setup on a test
cluster before enabling it in an installation. CI uses an in-memory API stub.

Snapshot refresh reads RoleBindings during object discovery to collect accounts
and group binding metadata. It reads them again for each namespace's direct
membership. When all scoped namespaces exist, the refresh makes three reads per
namespace plus one per ladder role before accounting for pagination.
