# MCP server for agents

The MCP adapter lets an agent submit access requests, read grants, decide request items and resolve drift on behalf of a person in dopusk. The HTTP and stdio transports expose the same tools and apply the same authorization rules.

## Run the adapter

From the source workspace, install dependencies and apply the dopusk migrations, including `007_agent_tokens`. Use the same `DOPUSK_CONFIG` and application-role database connection as the API. The worker processes any jobs enqueued by MCP.

| Transport | Command | Client configuration |
|---|---|---|
| Streamable HTTP | `bun run apps/mcp/src/main.ts http` | `POST /mcp` with `Authorization: Bearer <credential>` and `Accept: application/json, text/event-stream` |
| stdio | `bun run apps/mcp/src/main.ts stdio` | Launch from the workspace with `DOPUSK_MCP_TOKEN` injected by the client. Send one UTF-8 JSON-RPC message per line. |

HTTP listens on `127.0.0.1:3001` by default. Override the address with `DOPUSK_MCP_HOST` and `DOPUSK_MCP_PORT`. For remote clients, put the HTTP endpoint behind a TLS reverse proxy and apply a request limit per client address at the proxy. The adapter rejects browser origins by default. Set `DOPUSK_MCP_ALLOWED_ORIGINS` to a comma-separated list of exact origins if needed.

HTTP returns JSON responses and accepts notifications with an empty `202` response. `GET /mcp` returns `405`. Initialize with protocol version `2025-11-25` and send the negotiated version in `MCP-Protocol-Version` on subsequent HTTP requests. Server logs go to stderr, leaving stdio stdout for protocol messages.

## Register and revoke credentials

An operator with the application database connection registers credentials locally. Generate 32 cryptographically random bytes, encode them as unpadded base64url and prepend `dpsk_ag_`. Keep the resulting credential in a secret store and inject it into `DOPUSK_MCP_TOKEN` for registration. Use the same stored credential in the client.

```sh
bun run apps/mcp/src/main.ts register-token <person-id> [<comma-separated-scopes>] [<ttl-days>]
bun run apps/mcp/src/main.ts revoke-token <credential-id>
```

Registration returns only the ID and expiration timestamp. It defaults to `mcp:read` for 30 days and accepts a lifetime from 1 to 90 days. The storage contains a SHA-256 digest, the delegated identity, scopes and lifecycle metadata. Revoking the credential, blocking the person's sign-in or offboarding the person invalidates it. The adapter checks credential status and the current role on every call.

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

Tool execution errors contain a code and, when available, a domain reason code. Standard mutation audit events record the person as the actor ID, `agent` as the actor kind and the credential ID in the details. Business writes, audit records and any queue enqueue commit in the same transaction. Read tools use the existing access visibility policy.
