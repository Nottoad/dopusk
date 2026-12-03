# Telemetry receiver

The Cloudflare Worker accepts usage reports at `POST /v1/report` on
`telemetry.dopusk.dev`. Send a UTF-8 JSON object with `Content-Type:
application/json` and `Content-Length`. Both the declared size and the body are
limited to 4096 bytes. The [receiver schema](src/schema.ts) is a local copy of
the [v1 report schema from the telemetry client branch for #183](https://github.com/nottoad/dopusk/blob/668e31f282a60c78d4ff2bd4e1e78bd19cb8365ec7980670513fa9fe6fe49f96/packages/contract/src/schemas/telemetry.ts).
The [v1 example](test/fixtures/report.v1.json)
copies the client settings preview fixture that the receiver verifies in its
integration test. Update the schema and example together when the client
report format changes.

A successful request returns an empty `204` and replaces any earlier report
from the same installation on that UTC day. The Worker rate limits each
installation ID to five reports per minute at each Cloudflare location.
Requests beyond the limit get an empty `429`. Other empty responses include
`404` for the wrong path, `405` for the wrong method, `415` for the wrong media
type, `411` for a missing length, `413` for an oversized body, `400` for an
invalid report, and `503` if a binding fails.

## Storage and retention

D1 stores the random installation ID, the UTC day of receipt, the schema
version, the validated payload, and the country from `request.cf.country`.
Unknown countries are stored as SQL `NULL`. The ID is stored in the dedicated
column only. The receiver neither reads nor stores the IP address,
forwarding headers, User-Agent, or exact arrival time. Workers observability
is disabled. Keep invocation logs disabled and avoid live request tailing in
production.

At 00:20 UTC, the scheduled handler aggregates the previous day and deletes
raw rows dated more than 90 days before the current UTC day. The rollup and
deletion run in one D1 batch. Daily metrics have no installation IDs and are
kept indefinitely. The rolling active count includes installations with
reports on at least two distinct UTC days in the 30 days ending on the
metric's day. Reports are unsigned, so treat the counts as usage estimates.

## Aggregate queries

Run these queries in the D1 dashboard. Country and connector counts are daily
counts of reporting installations. A row with `metric = 'installations.active30d'`
holds the rolling total for its day.

```sql
SELECT day, metric, value, installations
FROM daily_metric
WHERE day >= date('now', '-30 days')
  AND (metric IN ('installations.active30d', 'country', 'version')
       OR metric LIKE 'connectors.%')
ORDER BY day DESC, metric, value;
```

## Development

Run `bun install --frozen-lockfile` and `bun run test:telemetry` from the
repository root. The tests use Node's built-in runner and Wrangler's local
Workers and D1 harness. They need no Cloudflare credentials or Internet
connection once dependencies are installed.

## Deployment

The [deployment workflow](../../.github/workflows/telemetry.yml) runs on
pushes to `main` that touch this app and can also be started manually on
`main`. It tests the receiver, applies pending remote D1 migrations, and
deploys the Worker in that order.

One-time maintainer setup:

1. In the Cloudflare account that owns the active `dopusk.dev` zone, create a
   D1 database named `dopusk-telemetry` without a jurisdiction restriction.
   The custom domain `telemetry.dopusk.dev` needs to be available in that zone.
2. Create a Cloudflare API token scoped to that account and zone. Grant
   account-level Workers administration for the initial Worker creation,
   account-level D1 Edit for migrations, and zone-level Workers Routes Write
   for the custom domain. After the Worker exists, scope its deployment
   access to Workers Editor. See the [Workers permissions reference](https://developers.cloudflare.com/workers/authorization/workers/)
   and [Cloudflare token permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/).
3. In the repository's GitHub settings, create the `cloudflare` environment
   restricted to `main`. Set `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID` as environment secrets and
   `TELEMETRY_D1_DATABASE_ID` as an environment variable. The checked-in
   Wrangler config uses a placeholder D1 ID.
4. Run the workflow from `main`. In Cloudflare, verify the custom domain,
   the disabled Workers logs, and the 00:20 UTC cron trigger. Add a WAF
   rate-limiting rule on `telemetry.dopusk.dev` that blocks more than ten
   requests per IP in ten seconds. Cloudflare applies the WAF rule at the
   edge, before requests reach the Worker.

The maintainer can smoke-test the deployment from this directory. Remove the
fixture row in D1 after confirming the `204`.

```sh
curl -sS -o /dev/null -w '%{http_code}\n' \
  -H 'Content-Type: application/json' --data-binary @test/fixtures/report.v1.json \
  https://telemetry.dopusk.dev/v1/report
```
