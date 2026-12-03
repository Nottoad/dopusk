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

At 00:20 UTC, the scheduled handler rebuilds yesterday's metrics and fills
missed rollups from the retained reports. It recovers daily counts for the
previous 90 UTC days. It can recover 30-day counts for the previous 61 UTC
days, whose entire 30-day windows are still within the retention period.
The rollup and deletion of raw rows older than 90 days run in one D1 batch.
If the batch fails, the next successful run can recover the missed day from
reports still within those limits.

Daily metrics have no installation IDs and are kept indefinitely. The
rolling active count includes installations with reports on at least two
distinct UTC days in the 30 days ending on the metric's day. Reports are
unsigned, so treat the counts as usage estimates.

## Public usage statistics

The [public usage statistics](https://telemetry.dopusk.dev/) page also has a
[Russian version](https://telemetry.dopusk.dev/ru/). The Worker renders both
as HTML without JavaScript and sets a one-hour cache lifetime. Use `GET /`
for English and `GET /ru/` for Russian. `HEAD` on either path returns `405`
with `Allow: GET`. `/ru` without the trailing slash returns `404`.

If D1 is unavailable, either page returns a localized `503` with
`Cache-Control: no-store`.

The 00:20 UTC cron writes a daily snapshot for the previous 30 complete UTC
days. It counts each reporting installation once and uses its latest report
in the window for version, deployment, country, and connector types in use.
An installation can contribute to multiple connector types. The page reads
only the latest snapshot in a single D1 query.

Groups with fewer than five installations are combined under **Other**.
For versions, deployment, and countries, one additional group is combined
when the total could reveal an **Other** count below five. The page withholds
positive totals and combined counts below five. Connector **Other** counts
each installation once across the combined types.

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
pushes to `main` that change the receiver, the workflow, or its pinned inputs.
It also runs manually on `main`. It tests the receiver, finds the D1 database
named `dopusk-telemetry`, applies pending migrations, and deploys the Worker.
A routine deploy stops before migrations if the database is missing or the name
is ambiguous.

1. In the Cloudflare account that owns the active `dopusk.dev` zone, create a
   Worker named `dopusk-telemetry` in **Workers & Pages** if it is missing.
   Create a dedicated receiver API token scoped to that account with
   **Account → D1 → Edit** and **Account → Workers Scripts → Edit**.
2. In GitHub **Settings → Environments → cloudflare**, allow deployments from
   `main` and add the environment secrets `CLOUDFLARE_TELEMETRY_API_TOKEN`
   (the receiver token) and `CLOUDFLARE_ACCOUNT_ID` (the Cloudflare account ID).
3. In GitHub **Actions → Deploy telemetry receiver → Run workflow**, select
   `main`. Enable `create_database` if the database is missing. The workflow
   reuses the database when it already exists and resolves the UUID on every run.
4. In the `dopusk.dev` zone, configure a [WAF rate-limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/create-zone-dashboard/)
   matching the path `/v1/report` across the zone. Count by IP with a threshold
   of ten requests in ten seconds and a ten-second **Block** action.
5. In the Worker dashboard under **Settings → Domains & Routes**, verify or add
   the Custom Domain `telemetry.dopusk.dev`. Verify that Workers logs are
   disabled and that the 00:20 UTC cron trigger is active.

The maintainer can smoke-test the deployment from this directory. Remove the
fixture row in D1 after confirming the `204`.

```sh
curl -sS -o /dev/null -w '%{http_code}\n' \
  -H 'Content-Type: application/json' --data-binary @test/fixtures/report.v1.json \
  https://telemetry.dopusk.dev/v1/report
```
