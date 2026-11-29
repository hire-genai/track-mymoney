import { NextResponse } from "next/server";
import { getSessionMfaVerified, getSessionUser } from "@/lib/auth";
import { getMfaState } from "@/lib/mfa-state";
import { isAdmin } from "@/lib/admin";

export async function GET() {
  const user = await getSessionUser({ allowUnverified: true });
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const state = await getMfaState(user.id);
  const mfaVerified = await getSessionMfaVerified();
  // Admins have no grace — gracePastDue is forced true if not enrolled.
  const admin = isAdmin(user);
  const gracePastDue = admin ? !state.enrolled : state.gracePastDue;
  return NextResponse.json({
    ok: true,
    enrolled: state.enrolled,
    mfaVerified,
    gracePastDue,
    graceUntil: state.graceUntil,
    requiresVerification: state.enrolled && !mfaVerified,
    requiresEnrollment: !state.enrolled && (admin || state.gracePastDue),
  });
}
