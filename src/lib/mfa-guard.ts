import "server-only";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { getSessionMfaVerified, getSessionUser } from "./auth";
import { getMfaState } from "./mfa-state";
import type { AuthUser } from "./types";

/**
 * Server-side page guard. Call after your own getSessionUser({ allowUnverified: true }) check.
 * If the user has TOTP enrolled but the current session hasn't passed
 * the second-factor step, redirect to /mfa. Does not force enrollment
 * (that would lock existing users out without warning).
 */
export async function requireMfaVerifiedPage(user: AuthUser): Promise<void> {
  const state = await getMfaState(user.id);
  if (!state.enrolled) return;
  const verified = await getSessionMfaVerified();
  if (!verified) redirect("/mfa");
}

/**
 * API-route guard. Returns `{ user }` on success or `{ response }` with a
 * 401/403 JSON error. Use at the top of mutating/data routes:
 *
 *   const gate = await requireMfaVerifiedApi();
 *   if ("response" in gate) return gate.response;
 *   const { user } = gate;
 */
export async function requireMfaVerifiedApi(): Promise<
  { user: AuthUser } | { response: NextResponse }
> {
  const user = await getSessionUser({ allowUnverified: true });
  if (!user) {
    return {
      response: NextResponse.json(
        { error: "Unauthorized", code: "UNAUTHORIZED" },
        { status: 401 },
      ),
    };
  }
  const state = await getMfaState(user.id);
  if (state.enrolled) {
    const verified = await getSessionMfaVerified();
    if (!verified) {
      return {
        response: NextResponse.json(
          { error: "Two-factor verification required", code: "MFA_REQUIRED" },
          { status: 403 },
        ),
      };
    }
  }
  return { user };
}
