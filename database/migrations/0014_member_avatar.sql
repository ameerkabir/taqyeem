-- The avatar a member picked when joining (a key from app/data/avatars.ts, e.g. 'camel').
-- NULL for members who joined before avatars existed; the app shows their name's initial.
-- The app validates the key; the database only stores it, so retiring a key needs no migration.
ALTER TABLE members ADD COLUMN avatar TEXT;
