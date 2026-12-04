-- Allow multiple accounts of the same type per child (e.g. two savings buckets).
PRAGMA foreign_keys=OFF;

CREATE TABLE accounts_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('chequing', 'savings', 'investment_cash')),
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'CAD',
  balance_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, name)
);

INSERT INTO accounts_new SELECT * FROM accounts;

DROP TABLE accounts;
ALTER TABLE accounts_new RENAME TO accounts;

PRAGMA foreign_keys=ON;