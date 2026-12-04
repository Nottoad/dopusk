const reportRetentionDays = 90;
const rollingWindowDays = 30;

// A newer batch may have pruned the start of this window after the gap check.
const retainedRollingWindow = `NOT EXISTS (
  SELECT 1 FROM daily_metric
  WHERE day >= date(?1, '+${reportRetentionDays - rollingWindowDays} days')
    AND metric = 'installations.active30d' AND value = 'all'
)`;

const retentionStart = `-${reportRetentionDays} days`;
const firstCompleteWindowEnd = `-${reportRetentionDays - rollingWindowDays + 1} days`;

export async function aggregateReports(db: D1Database, scheduledTime: number): Promise<void> {
  const today = new Date(scheduledTime).toISOString().slice(0, 10);
  const { results: days } = await db
    .prepare(`
      WITH RECURSIVE retained_days(day) AS (
        SELECT date(?1, ?2)
        UNION ALL
        SELECT date(day, '+1 day') FROM retained_days WHERE day < date(?1, '-1 day')
      ), windows AS (
        SELECT day, date(day, '+1 day') AS window_end, day >= date(?1, ?3) AS complete_window
        FROM retained_days
      )
      SELECT window_end, complete_window
      FROM windows
      WHERE window_end = ?1 OR (
        EXISTS (
          SELECT 1 FROM report
          WHERE day BETWEEN CASE WHEN complete_window THEN date(window_end, '-${rollingWindowDays} days')
                                 ELSE windows.day END AND windows.day
        )
        AND NOT EXISTS (
          SELECT 1 FROM daily_metric
          WHERE day = windows.day
            AND metric = CASE WHEN complete_window THEN 'installations.active30d' ELSE 'country' END
        )
      )
    `)
    .bind(today, retentionStart, firstCompleteWindowEnd)
    .all<{ window_end: string; complete_window: number }>();

  const dailyMetrics = db.prepare(`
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
    ON CONFLICT (day, metric, value) DO NOTHING
  `);
  const activeInstallations = db.prepare(`
    INSERT INTO daily_metric (day, metric, value, installations)
    SELECT date(?1, '-1 day'), 'installations.active30d', 'all', count(*)
    FROM (
      SELECT installation_id
      FROM report
      WHERE day >= date(?1, '-${rollingWindowDays} days') AND day < ?1
      GROUP BY installation_id
      HAVING count(*) >= 2
    )
    HAVING ${retainedRollingWindow}
    ON CONFLICT (day, metric, value) DO NOTHING
  `);

  await db.batch([
    db
      .prepare(
        `DELETE FROM daily_metric WHERE day = date(?1, '-1 day') AND ${retainedRollingWindow}`,
      )
      .bind(today),
    ...days.flatMap(({ window_end, complete_window }) => [
      dailyMetrics.bind(window_end),
      ...(complete_window ? [activeInstallations.bind(window_end)] : []),
    ]),
    db.prepare("DELETE FROM report WHERE day < date(?, ?)").bind(today, retentionStart),
  ]);
}
