import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import type { AuthUser } from "./types";

export const AUTH_COOKIE = "fm_session";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

function getSecret(): Uint8Array {
  const raw = process.env.JWT_SECRET;
  if (!raw) throw new Error("JWT_SECRET is not configured");
  return new TextEncoder().encode(raw);
}

// 32 chars; excludes 0/O/1/I/L to avoid read-aloud / copy mistakes.
const OTP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const OTP_LENGTH = 10;
export const OTP_PATTERN = new RegExp(`^[${OTP_ALPHABET}]{${OTP_LENGTH}}$`);

export function generateOtp(): string {
  // Rejection sampling keeps the distribution uniform across the alphabet.
  const n = OTP_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < OTP_LENGTH) {
    for (const b of randomBytes(OTP_LENGTH * 2)) {
      if (b >= limit) continue;
      out += OTP_ALPHABET[b % n];
      if (out.length === OTP_LENGTH) break;
    }
  }
  return out;
}

export function normalizeOtp(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export function hashOtp(code: string): string {
  return createHash("sha256").update(normalizeOtp(code)).digest("hex");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function nameFromEmail(email: string): string {
  const local = email.split("@")[0] || "User";
  const cleaned = local.replace(/[._-]+/g, " ");
  return cleaned
    .split(" ")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export async function createSession(user: AuthUser, opts: { mfaVerified?: boolean } = {}): Promise<void> {
  const token = await new SignJWT({
    sub: String(user.id),
    email: user.email,
    name: user.name,
    mfa_verified: opts.mfaVerified === true,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());

  const store = await cookies();
  store.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(AUTH_COOKIE);
}

/**
 * Returns the current user if the session cookie is valid. By default, if the
 * user has TOTP enrolled but hasn't passed the second-factor step yet, this
 * returns null so API routes and pages treat the request as unauthenticated.
 * Pass `{ allowUnverified: true }` from callers that must work pre-MFA — the
 * /mfa/* routes, /auth/me, and the page shells that explicitly redirect to
 * /mfa themselves.
 */
export async function getSessionUser(
  opts: { allowUnverified?: boolean } = {},
): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(AUTH_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (!payload.sub || !payload.email || !payload.name) return null;
    const user: AuthUser = {
      id: Number(payload.sub),
      email: String(payload.email),
      name: String(payload.name),
    };
    if (opts.allowUnverified) return user;
    if (payload.mfa_verified === true) return user;
    // Session exists but has not passed MFA; check if user is enrolled.
    const { getMfaState } = await import("./mfa-state");
    const state = await getMfaState(user.id);
    if (!state.enrolled) return user;
    return null;
  } catch {
    return null;
  }
}

/** Returns true if the current session has already passed the TOTP step. */
export async function getSessionMfaVerified(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(AUTH_COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return payload.mfa_verified === true;
  } catch {
    return false;
  }
}

export async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (!payload.sub || !payload.email || !payload.name) return null;
    return {
      id: Number(payload.sub),
      email: String(payload.email),
      name: String(payload.name),
    };
  } catch {
    return null;
  }
}
