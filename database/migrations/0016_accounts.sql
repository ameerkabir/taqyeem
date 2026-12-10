-- Spike (magic links): an optional account, found by email, that a browser can sign in to.
-- Signing in links the browser's board memberships to the account, and restores the
-- account's memberships on another device. Boards and members work without one.
CREATE TABLE accounts (
  id         TEXT PRIMARY KEY NOT NULL,
  email      TEXT NOT NULL UNIQUE CHECK (length(email) BETWEEN 3 AND 254),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- One row per emailed link. Only a SHA-256 of the token is stored, so a database leak
-- cannot be turned into sign-ins. A link works once, before expires_at.
CREATE TABLE sign_in_links (
  token_hash TEXT PRIMARY KEY NOT NULL,
  email      TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);
CREATE INDEX sign_in_links_email ON sign_in_links(email, created_at);

ALTER TABLE members ADD COLUMN account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL;
CREATE INDEX members_account_id ON members(account_id);
