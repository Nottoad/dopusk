# MCP server for agents

The MCP adapter lets an agent submit access requests, read grants, decide request items and resolve drift on behalf of a person in dopusk. The HTTP and stdio transports expose the same tools and apply the same authorization rules.

## Transports

The transport handlers use a credential lookup port. The PostgreSQL store and process entrypoint are pending. To exercise the handlers against PostgreSQL with a test credential provider, run `bun test --timeout 60000 apps/mcp`.

| Transport | Client protocol |
|---|---|
| Streamable HTTP | `POST /mcp` with `Authorization: Bearer <credential>` and `Accept: application/json, text/event-stream` |
| stdio | Send one UTF-8 JSON-RPC message per line. The caller passes the credential to the handler at startup. |

HTTP returns JSON responses and accepts notifications with an empty `202` response. `GET /mcp` returns `405`. Initialize with protocol version `2025-11-25` and send the negotiated version in `MCP-Protocol-Version` on subsequent HTTP requests. The HTTP handler rejects supplied origins outside the configured allowlist.

## Delegated credentials

The authentication port looks up credentials by SHA-256 digest and checks expiration, revocation, the person's current role, active status and sign-in ban on every call. The registration use case accepts a random 32-byte value encoded as unpadded base64url with the prefix `dpsk_ag_` and a lifetime from 1 to 90 days. Registration and revocation send the storage mutation and a `cli.command` audit event through one transaction. The storage port receives the digest and the audit event carries the credential ID and metadata.

Signed-in people, including administrators, can register credentials only for themselves. Administrators can revoke a credential issued by another person.

## Tools and scopes

| Tool | Scope | Input and behavior |
|---|---|---|
| `create_request` | `mcp:request` | `{ items, justification?, beneficiaryId? }`. Uses the normal catalog, term and request-for-others rules. |
| `list_my_grants` | `mcp:read` | `{ history?, limit?, cursor? }`. Lists grants of the delegated person. |
| `get_person_grants` | `mcp:read` | `{ id }` for a person. Returns grants visible to the delegated person. |
| `decide_request_item` | `mcp:approve` | `{ itemId, decision, comment? }`. The person must be eligible to decide a standard access or extension item. |
| `accept_drift` | `mcp:drift` | `{ id }` for an extra drift item. An administrator can record the access as an imported grant. |
| `enforce_drift` | `mcp:drift` | `{ id }` for a drift item. An administrator can queue a correction and receives the task ID. |

The delegated person cannot decide their own request, decide another step of the same item, or resolve drift on their own account. `tools/list` reflects the current role and scopes. Each process allows up to 60 read calls and 10 mutation calls per credential per minute and accepts messages up to 64 KiB.

Tool execution errors contain a code and, when available, a domain reason code. Standard mutation audit events record the person as the actor ID and `agent` as the actor kind. Business writes, audit records and any queue enqueue commit in the same transaction. Read tools use the existing access visibility policy.
