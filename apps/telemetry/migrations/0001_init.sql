CREATE TABLE report (
  installation_id TEXT NOT NULL CHECK (length(installation_id) = 36),
  day TEXT NOT NULL,
  schema INTEGER NOT NULL,
  body TEXT NOT NULL CHECK (json_valid(body) AND length(CAST(body AS BLOB)) <= 4096),
  country TEXT CHECK (country GLOB '[A-Z][A-Z]'),
  PRIMARY KEY (installation_id, day)
) WITHOUT ROWID;

CREATE INDEX report_day ON report (day);

CREATE TABLE daily_metric (
  day TEXT NOT NULL,
  metric TEXT NOT NULL,
  value TEXT NOT NULL,
  installations INTEGER NOT NULL,
  PRIMARY KEY (day, metric, value)
) WITHOUT ROWID;
