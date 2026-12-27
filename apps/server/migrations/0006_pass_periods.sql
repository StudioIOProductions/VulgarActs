-- When each account was a Pass member. A deck released inside any of these periods is theirs to keep.
CREATE TABLE IF NOT EXISTS pass_periods (
  id TEXT PRIMARY KEY,            -- "stripe:<subscription id>", or "admin:<account id>"
  account_id TEXT NOT NULL REFERENCES accounts(id),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pass_periods_account ON pass_periods(account_id);
INSERT OR IGNORE INTO pass_periods (id, account_id, starts_at, ends_at)
  SELECT CASE WHEN source = 'admin' THEN 'admin:' || account_id ELSE source END, account_id, granted_at, COALESCE(expires_at, '2099-01-01T00:00:00.000Z') FROM entitlements WHERE sku = 'pass';
