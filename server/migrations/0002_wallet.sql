-- Earned cosmetics for anonymous profiles. Existing profiles start with an empty wallet.
CREATE TABLE profile_wallets (
  profile_id TEXT PRIMARY KEY REFERENCES profiles (id) ON DELETE CASCADE,
  tickets INTEGER NOT NULL DEFAULT 0 CHECK (tickets >= 0),
  stamps INTEGER NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  earned_seconds INTEGER NOT NULL DEFAULT 0 CHECK (earned_seconds >= 0)
) WITHOUT ROWID;

CREATE TABLE profile_wallet_days (
  profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  earned_day INTEGER NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds BETWEEN 0 AND 10800),
  PRIMARY KEY (profile_id, earned_day)
) WITHOUT ROWID;
CREATE INDEX wallet_days_age ON profile_wallet_days (earned_day);

-- A receipt is written before its effects. Its unique key makes ambiguous retries safe.
CREATE TABLE profile_earn_receipts (
  profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  receipt TEXT NOT NULL,
  earned_day INTEGER NOT NULL,
  earned_seconds INTEGER NOT NULL CHECK (earned_seconds BETWEEN 1 AND 10800),
  play_seconds INTEGER NOT NULL,
  distance_m INTEGER NOT NULL,
  sessions INTEGER NOT NULL,
  hosted INTEGER NOT NULL,
  PRIMARY KEY (profile_id, receipt)
) WITHOUT ROWID;
CREATE INDEX wallet_receipts_age ON profile_earn_receipts (earned_day);

CREATE TABLE profile_cosmetics (
  profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  sku INTEGER NOT NULL CHECK (sku > 0),
  ticket_cost INTEGER NOT NULL CHECK (ticket_cost >= 0),
  stamp_cost INTEGER NOT NULL CHECK (stamp_cost >= 0),
  CHECK ((ticket_cost > 0) + (stamp_cost > 0) = 1),
  PRIMARY KEY (profile_id, sku)
) WITHOUT ROWID;

-- Count at most three hours per UTC day; carry unfinished minutes between days.
-- Wallet changes and the legacy profile statistics commit together with the receipt.
CREATE TRIGGER wallet_apply_earned_receipt AFTER INSERT ON profile_earn_receipts
BEGIN
  INSERT INTO profile_wallets (profile_id) VALUES (NEW.profile_id)
    ON CONFLICT (profile_id) DO NOTHING;
  INSERT INTO profile_wallet_days (profile_id, earned_day) VALUES (NEW.profile_id, NEW.earned_day)
    ON CONFLICT (profile_id, earned_day) DO NOTHING;
  UPDATE profile_wallets
  SET (tickets, stamps, earned_seconds) = (
    SELECT tickets + 5 * ((earned_seconds + granted) / 60 - earned_seconds / 60),
           stamps + ((earned_seconds + granted) / 300 - earned_seconds / 300),
           earned_seconds + granted
    FROM (
      SELECT MIN(NEW.earned_seconds, 10800 - seconds) AS granted
      FROM profile_wallet_days WHERE profile_id = NEW.profile_id AND earned_day = NEW.earned_day
    )
  )
  WHERE profile_id = NEW.profile_id AND EXISTS (
    SELECT 1 FROM profile_wallet_days WHERE profile_id = NEW.profile_id AND earned_day = NEW.earned_day AND seconds < 10800
  );
  UPDATE profile_wallet_days SET seconds = MIN(10800, seconds + NEW.earned_seconds)
    WHERE profile_id = NEW.profile_id AND earned_day = NEW.earned_day AND seconds < 10800;
  UPDATE progress SET play_seconds = play_seconds + NEW.play_seconds, distance_m = distance_m + NEW.distance_m,
    sessions = sessions + NEW.sessions, hosted = hosted + NEW.hosted
    WHERE profile_id = NEW.profile_id AND (NEW.play_seconds > 0 OR NEW.distance_m > 0 OR NEW.sessions > 0 OR NEW.hosted > 0);
END;

-- Only a newly inserted inventory item incurs a charge. The affordability check and
-- current profile version are tested in the same INSERT issued by the Worker.
CREATE TRIGGER wallet_charge_cosmetic AFTER INSERT ON profile_cosmetics
BEGIN
  UPDATE profile_wallets SET tickets = tickets - NEW.ticket_cost, stamps = stamps - NEW.stamp_cost
    WHERE profile_id = NEW.profile_id;
END;
