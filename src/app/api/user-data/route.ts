import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { loadUserData } from "@/lib/user-data";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  try {
    const { txns, unparsed } = await loadUserData(user.id);
    return NextResponse.json({ ok: true, txns, unparsed }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Failed to load user data", e);
    return NextResponse.json(
      { error: "Failed to load data", code: "LOAD_ERROR" },
      { status: 500 },
    );
  }
}
