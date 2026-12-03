import { preparePublicRollup } from "./public-aggregate.ts";

export async function aggregateReports(db: D1Database, scheduledTime: number): Promise<void> {
  const today = new Date(scheduledTime).toISOString().slice(0, 10);
  await db.batch([
    db.prepare("DELETE FROM daily_metric WHERE day = date(?, '-1 day')").bind(today),
    db
      .prepare(`
        WITH report_metrics AS (
          SELECT
            replace(substr(field.fullkey, 3), '"', '') AS metric,
            coalesce(CAST(field.atom AS TEXT), 'unknown') AS value
          FROM report, json_tree(report.body) AS field
          WHERE day = date(?1, '-1 day') AND field.type NOT IN ('object', 'array')
          UNION ALL
          SELECT 'country', coalesce(country, 'unknown')
          FROM report
          WHERE day = date(?1, '-1 day')
        )
        INSERT INTO daily_metric (day, metric, value, installations)
        SELECT date(?1, '-1 day'), metric, value, count(*)
        FROM report_metrics
        GROUP BY metric, value
      `)
      .bind(today),
    db
      .prepare(`
        INSERT INTO daily_metric (day, metric, value, installations)
        SELECT date(?1, '-1 day'), 'installations.active30d', 'all', count(*)
        FROM (
          SELECT installation_id
          FROM report
          WHERE day >= date(?1, '-30 days') AND day < ?1
          GROUP BY installation_id
          HAVING count(*) >= 2
        )
      `)
      .bind(today),
    preparePublicRollup(db, today),
    db.prepare("DELETE FROM report WHERE day < date(?, '-90 days')").bind(today),
  ]);
}
