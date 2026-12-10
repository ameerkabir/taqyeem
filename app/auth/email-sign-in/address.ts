/** RFC 5321 limits: the whole address, and its part before the @. */
export const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;

const ADDRESS = new RegExp(
  `^([a-z0-9._+-]{1,${MAX_LOCAL_LENGTH}})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63})$`,
);

/**
 * A conservative ASCII form, or null. Rejects quoting, `%`, `!` and other characters that
 * mail systems read differently, so one inbox cannot be spelled two ways.
 */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  let email = value.trim().toLowerCase();
  let local = ADDRESS.exec(email)?.[1];
  if (!local || email.length > MAX_EMAIL_LENGTH || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return null;
  }
  return email;
}
