CREATE TABLE IF NOT EXISTS pilots (
  account TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  best REAL NOT NULL DEFAULT 0,
  last REAL NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  achieved_at INTEGER NOT NULL DEFAULT 0,
  flight_id TEXT,
  seed INTEGER,
  started INTEGER,
  leg INTEGER NOT NULL DEFAULT 0,
  ticks INTEGER NOT NULL DEFAULT 0,
  complete INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ranking ON pilots(best DESC, achieved_at ASC);

-- Exploration is independent of all existing flight records.
CREATE TABLE IF NOT EXISTS explorers (
  account TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL,
  state TEXT NOT NULL
);
