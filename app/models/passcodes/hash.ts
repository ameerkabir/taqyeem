// Passcodes are only ever stored as a salted PBKDF2 hash.
import { MAX_PASSCODE_LENGTH, MIN_PASSCODE_LENGTH } from "../../data/limits.ts";

// The most the Workers runtime accepts. Stored with each hash, so it can be raised later.
const ITERATIONS = 100_000;
const KEY_BYTES = 32;

/**
 * What both setting and entering a passcode compare. Arabic and Persian digits count as the
 * digits they are, so a code shared as ١٢٣ can be typed on either keyboard.
 */
export function normalizePasscode(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  return value
    .normalize("NFKC")
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) & 0xf))
    .trim();
}

export function passcodeLengthError(passcode: string): "short" | "long" | null {
  let length = [...passcode].length;
  if (length < MIN_PASSCODE_LENGTH) {
    return "short";
  }
  return length > MAX_PASSCODE_LENGTH ? "long" : null;
}

function toBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(text: string) {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

async function derive(passcode: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  let key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  let bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

export async function hashPasscode(passcode: string): Promise<string> {
  let salt = crypto.getRandomValues(new Uint8Array(16));
  let derived = await derive(passcode, salt, ITERATIONS);
  return `pbkdf2-sha256$${ITERATIONS}$${toBase64(salt)}$${toBase64(derived)}`;
}

/** Looks at every byte, so the time taken says nothing about how many matched. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) {
    difference |= a[i] ^ (b[i] ?? 0);
  }
  return difference === 0;
}

export async function verifyPasscode(passcode: string, stored: string): Promise<boolean> {
  let [scheme, iterations, salt, expected] = stored.split("$");
  if (scheme !== "pbkdf2-sha256" || !salt || !expected) {
    return false;
  }
  let derived = await derive(passcode, fromBase64(salt), Number(iterations));
  return constantTimeEqual(derived, fromBase64(expected));
}
