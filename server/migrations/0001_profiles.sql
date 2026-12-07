-- Anonymous online profiles (phase 2). No email, name, age, location or IP is ever stored.
-- `recovery` holds only an HMAC of the one-time recovery code, never the code itself.
-- Days are whole days since 1970-01-01 (UTC), so no exact times are kept.
CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  recovery TEXT NOT NULL UNIQUE,
  tv INTEGER NOT NULL DEFAULT 1,
  created_day INTEGER NOT NULL,
  seen_day INTEGER NOT NULL
);
CREATE INDEX profiles_seen_day ON profiles (seen_day);

-- Progress the server measures itself (players cannot send these numbers).
CREATE TABLE progress (
  profile_id TEXT PRIMARY KEY REFERENCES profiles (id) ON DELETE CASCADE,
  play_seconds INTEGER NOT NULL DEFAULT 0,
  distance_m INTEGER NOT NULL DEFAULT 0,
  sessions INTEGER NOT NULL DEFAULT 0,
  hosted INTEGER NOT NULL DEFAULT 0
);
