-- Spike (email sign-in): an optional account, found by email, that a browser can sign in to.
-- Signing in links the browser's board memberships to the account, and restores the
-- account's memberships on another device. Boards and members work without one.
CREATE TABLE accounts (
  id         TEXT PRIMARY KEY NOT NULL,
  email      TEXT NOT NULL UNIQUE CHECK (length(email) BETWEEN 3 AND 254),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- The live sign-in credential per address and method: at most one link and one code.
-- Only a SHA-256 of a link token, or an HMAC of a code, is stored. A row is deleted when
-- it is used, so it works once. Shaped like remix/auth's proposed email storage (#11964).
CREATE TABLE email_auth_entries (
  provider   TEXT NOT NULL CHECK (provider IN ('magic-link', 'email-code')),
  email      TEXT NOT NULL,
  secret     TEXT NOT NULL,
  return_to  TEXT,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (provider, email)
);
CREATE INDEX email_auth_entries_secret ON email_auth_entries(provider, secret);

ALTER TABLE members ADD COLUMN account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL;
CREATE INDEX members_account_id ON members(account_id);
