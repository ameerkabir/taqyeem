// Small Web Crypto helpers for sign-in secrets. Nothing here touches the database.

const encoder = new TextEncoder();

/** Bytes behind a link token: 256 bits. */
const TOKEN_BYTES = 32;
export const CODE_DIGITS = 6;
const CODE_RANGE = 10 ** CODE_DIGITS;
const UINT32_MAX = 0xffffffff;

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}

export async function hmac(secret: string, text: string): Promise<string> {
  let key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
}

/** Compares in time that depends only on the length, so a guess learns nothing from timing. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

/** A URL-safe random token. */
export function randomToken(): string {
  let bytes = crypto.getRandomValues(new Uint8Array(TOKEN_BYTES));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Six digits, uniformly: values past the largest multiple of a million are redrawn. */
export function randomCode(): string {
  let limit = Math.floor(UINT32_MAX / CODE_RANGE) * CODE_RANGE;
  for (;;) {
    let [value] = crypto.getRandomValues(new Uint32Array(1));
    if (value < limit) {
      return String(value % CODE_RANGE).padStart(CODE_DIGITS, "0");
    }
  }
}

/** A code as typed (spaces allowed), or null when it cannot be one. */
export function readCode(value: unknown): string | null {
  let code = typeof value === "string" ? value.replace(/\s/g, "") : "";
  return new RegExp(`^\\d{${CODE_DIGITS}}$`).test(code) ? code : null;
}
