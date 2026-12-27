-- Custom cards players reported. Deleted after 90 days (reports.ts).
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  reason TEXT NOT NULL,
  author_name TEXT,
  author_account TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_created ON reports (created_at);
-- An account blocked from the service is treated as signed out everywhere.
ALTER TABLE accounts ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;
