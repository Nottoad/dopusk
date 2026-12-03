export const anonymityThreshold = 5;
export const reportRetentionDays = 90;
export const rollingWindowDays = 30;

// A newer batch may have pruned the start of this window after the gap check.
export const retainedRollingWindow = `NOT EXISTS (
  SELECT 1 FROM daily_metric
  WHERE day >= date(?1, '+${reportRetentionDays - rollingWindowDays} days')
    AND metric = 'installations.active30d' AND value = 'all'
)`;

type PublicMetric = "installations" | "version" | "deployment" | "country" | "connector";

type PublicRow = {
  day: string;
  starts: string;
  metric: PublicMetric;
  value: string;
  installations: number;
};

export function preparePublicRollup(db: D1Database, today: string): D1PreparedStatement {
  return db
    .prepare(`
      WITH latest_reports AS (
        SELECT installation_id, max(day) AS day
        FROM report
        WHERE day >= date(?1, '-${rollingWindowDays} days') AND day < ?1
        GROUP BY installation_id
      ),
      cohort AS (
        SELECT installation_id, body, country
        FROM latest_reports JOIN report USING (installation_id, day)
      ),
      memberships AS (
        SELECT 'version' AS metric, coalesce(json_extract(body, '$.version'), 'unknown') AS value,
               installation_id FROM cohort
        UNION ALL
        SELECT 'deployment', json_extract(body, '$.deployment'), installation_id FROM cohort
        UNION ALL
        SELECT 'country', coalesce(country, 'unknown'), installation_id FROM cohort
        UNION ALL
        SELECT 'connector', connector.key, installation_id
        FROM cohort, json_each(body, '$.connectors') AS connector
        WHERE connector.atom <> '0'
      ),
      buckets AS (
        SELECT metric, value, count(*) AS installations,
               count(*) < ?2 OR value = 'other' AS pooled
        FROM memberships GROUP BY metric, value
      ),
      ranked_buckets AS (
        SELECT metric, value, pooled,
               sum(installations) FILTER (WHERE pooled) OVER (PARTITION BY metric) AS pooled_size,
               row_number() OVER (PARTITION BY metric ORDER BY pooled, installations, value) AS rank
        FROM buckets
      ),
      public_memberships AS (
        SELECT metric, installation_id,
               CASE
                 -- A second bucket keeps the total from revealing a small count.
                 WHEN pooled OR (metric <> 'connector' AND pooled_size < ?2 AND rank = 1)
                 THEN 'other' ELSE value
               END AS bucket
        FROM memberships JOIN ranked_buckets USING (metric, value)
      )
      INSERT INTO daily_metric (day, metric, value, installations)
      SELECT date(?1, '-1 day'), 'public30d.installations', 'all', count(*) FROM cohort
      HAVING ${retainedRollingWindow}
      UNION ALL
      SELECT date(?1, '-1 day'), 'public30d.' || metric, bucket, count(DISTINCT installation_id)
      FROM public_memberships GROUP BY metric, bucket
      HAVING ${retainedRollingWindow}
      ON CONFLICT (day, metric, value) DO NOTHING
    `)
    .bind(today, anonymityThreshold);
}

export async function readPublicSnapshot(db: D1Database): Promise<PublicRow[]> {
  const { results } = await db
    .prepare(`
      WITH snapshot AS (
        SELECT day FROM daily_metric
        WHERE day >= date('now', '-30 days') AND day < date('now')
          AND metric = 'public30d.installations' AND value = 'all'
        ORDER BY day DESC LIMIT 1
      )
      SELECT day, date(day, '-29 days') AS starts, substr(metric, length('public30d.') + 1) AS metric,
             value, installations
      FROM snapshot JOIN daily_metric USING (day)
      WHERE metric GLOB 'public30d.*'
      ORDER BY metric, value = 'other', installations DESC, value
    `)
    .all<PublicRow>();
  return results;
}
