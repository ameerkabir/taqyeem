// The avatars a member can pick when joining or creating a board. A member stores only the
// key, so the picture behind a key can change later (drawn icons, generated images) without
// touching stored data. Keys are permanent: rename the glyph or label, never the key.
//
// The set is chosen for a mostly Sudanese, mostly Muslim audience:
// - "things" (no living beings) comes first and supplies the default, for members who avoid
//   pictures of animals;
// - no religious symbols, so nothing sacred sits next to a complaint or a joke;
// - no dog, pig, owl, alcohol, gambling or smoking, and no human faces.

export const avatarGroups = ["things", "animals", "letters"] as const;
export type AvatarGroup = (typeof avatarGroups)[number];

export const avatars = [
  { key: "coffee", glyph: "☕", group: "things" },
  { key: "tea", glyph: "🍵", group: "things" },
  { key: "hibiscus", glyph: "🌺", group: "things" },
  { key: "palm", glyph: "🌴", group: "things" },
  { key: "sunflower", glyph: "🌻", group: "things" },
  { key: "cactus", glyph: "🌵", group: "things" },
  { key: "leaf", glyph: "🍃", group: "things" },
  { key: "wave", glyph: "🌊", group: "things" },
  { key: "mountain", glyph: "⛰️", group: "things" },
  { key: "sun", glyph: "☀️", group: "things" },
  { key: "star", glyph: "⭐", group: "things" },
  { key: "watermelon", glyph: "🍉", group: "things" },
  { key: "mango", glyph: "🥭", group: "things" },
  { key: "peanut", glyph: "🥜", group: "things" },
  { key: "football", glyph: "⚽", group: "things" },
  { key: "kite", glyph: "🪁", group: "things" },
  { key: "books", glyph: "📚", group: "things" },
  { key: "pottery", glyph: "🏺", group: "things" },

  { key: "camel", glyph: "🐪", group: "animals" },
  { key: "lion", glyph: "🦁", group: "animals" },
  { key: "elephant", glyph: "🐘", group: "animals" },
  { key: "giraffe", glyph: "🦒", group: "animals" },
  { key: "hippo", glyph: "🦛", group: "animals" },
  { key: "crocodile", glyph: "🐊", group: "animals" },
  { key: "horse", glyph: "🐎", group: "animals" },
  { key: "eagle", glyph: "🦅", group: "animals" },
  { key: "parrot", glyph: "🦜", group: "animals" },
  { key: "flamingo", glyph: "🦩", group: "animals" },
  { key: "turtle", glyph: "🐢", group: "animals" },
  { key: "cat", glyph: "🐈", group: "animals" },
  { key: "rabbit", glyph: "🐇", group: "animals" },
  { key: "fish", glyph: "🐟", group: "animals" },

  { key: "letter-alif", glyph: "أ", group: "letters" },
  { key: "letter-ba", glyph: "ب", group: "letters" },
  { key: "letter-jim", glyph: "ج", group: "letters" },
  { key: "letter-dal", glyph: "د", group: "letters" },
  { key: "letter-ra", glyph: "ر", group: "letters" },
  { key: "letter-sin", glyph: "س", group: "letters" },
  { key: "letter-ain", glyph: "ع", group: "letters" },
  { key: "letter-fa", glyph: "ف", group: "letters" },
  { key: "letter-qaf", glyph: "ق", group: "letters" },
  { key: "letter-mim", glyph: "م", group: "letters" },
  { key: "letter-nun", glyph: "ن", group: "letters" },
  { key: "letter-ya", glyph: "ي", group: "letters" },
] as const satisfies readonly { key: string; glyph: string; group: AvatarGroup }[];

export type AvatarKey = (typeof avatars)[number]["key"];
export type Avatar = (typeof avatars)[number];

/** How many background colours an avatar can have (see ui/avatar.tsx). */
export const AVATAR_TONES = 6;

const byKey = new Map<string, Avatar>(avatars.map((avatar) => [avatar.key, avatar]));

/** The avatar for a stored key, or undefined for null, unknown or retired keys. */
export function findAvatar(key: string | null | undefined): Avatar | undefined {
  return key ? byKey.get(key) : undefined;
}

export function isAvatarKey(value: unknown): value is AvatarKey {
  return typeof value === "string" && byKey.has(value);
}

/** A default for a form nobody has touched yet: always a non-living one. */
export function randomDefaultAvatar(random: () => number = Math.random): AvatarKey {
  let things = avatars.filter((avatar) => avatar.group === "things");
  return things[Math.floor(random() * things.length)].key;
}

/** A stable colour for an avatar, or for a member without one (from their name). */
export function avatarTone(seed: string): number {
  let hash = 0;
  for (let char of seed) {
    hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  }
  return hash % AVATAR_TONES;
}

/** What a member without an avatar shows: the first character of their name. */
export function nameInitial(displayName: string): string {
  let segments = new Intl.Segmenter().segment(displayName.trim());
  let first = segments[Symbol.iterator]().next().value?.segment ?? "?";
  return first.toLocaleUpperCase();
}

/** Reads the one avatar field of a form. Anything missing, repeated or unknown is no avatar. */
export function readAvatarField(data: FormData, name = "avatar"): AvatarKey | null {
  let values = data.getAll(name);
  return values.length === 1 && isAvatarKey(values[0]) ? values[0] : null;
}
