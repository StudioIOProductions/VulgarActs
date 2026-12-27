-- Custom cards a player saved after a game. `cards` is a JSON array of strings.
CREATE TABLE IF NOT EXISTS house_decks (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  cards TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS house_decks_account ON house_decks(account_id, created_at);
