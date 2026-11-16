import type { AuthUser } from "./types";

/**
 * Admin access is controlled via the ADMIN_EMAILS env var (comma-separated).
 * Case-insensitive. Falls back to no admins when unset.
 */
export function isAdmin(user: AuthUser | null | undefined): boolean {
  if (!user?.email) return false;
  const raw = process.env.ADMIN_EMAILS;
  if (!raw) return false;
  const allow = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allow.includes(user.email.toLowerCase());
}
