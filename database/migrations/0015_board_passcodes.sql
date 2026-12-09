-- Optional passcode per board (#10). A separate table, so code already running never reads it
-- and existing boards stay open. Removing a passcode keeps the row with a NULL hash: the
-- version only ever rises, so an old access cookie can never become valid again.
CREATE TABLE board_passcodes (
  board_id TEXT PRIMARY KEY NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  hash     TEXT,
  version  INTEGER NOT NULL CHECK (version >= 1)
);
