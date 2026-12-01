import type { AuthUser } from "./types";

/**
 * Admin access is controlled via the ADMIN_EMAILS env var (comma-separated).
 * Case-insensitive. Falls back to no admins when unset.
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const raw = process.env.ADMIN_EMAILS;
  if (!raw) return false;
  const allow = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allow.includes(email.toLowerCase());
}

export function isAdmin(user: AuthUser | null | undefined): boolean {
  return isAdminEmail(user?.email);
}

/**
 * True when a `next` destination requires admin privileges. Used by the
 * login API routes to reject non-admin emails BEFORE an OTP is generated
 * or emailed — so non-admins never receive a code for `/admin` attempts.
 */
export function isAdminIntent(next: string | null | undefined): boolean {
  if (typeof next !== "string") return false;
  return next === "/admin" || next.startsWith("/admin/") || next.startsWith("/admin?");
}

export const ADMIN_RESTRICTED_MESSAGE = "This page is restricted for you.";
