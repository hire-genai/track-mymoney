import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getHouseholdContext } from "@/lib/assets";
import { NextRequest, NextResponse } from "next/server";

type AssetKind =
  | "insurance" | "investments" | "gold" | "bank" | "property" | "vehicles"
  | "money_given" | "loans" | "personal_docs" | "legal" | "digital" | "contacts";

interface AssetEntry {
  id?: string;
  kind: AssetKind;
  values: Record<string, string>;
  personId?: string;
  sourceUploadId?: string;
}

// Reserved key used to stow the upload id inside the `data` JSONB so it
// survives server round-trips. Filtered back out into entry.sourceUploadId
// on read so callers never see it in `values`.
const UPLOAD_ID_KEY = "__sourceUploadId";

interface Person {
  id: string;
  name: string;
  role: string;
  dob: string;
  notes: string;
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  const q = sql();
  const owner_id = ctx.ownerId;

  if (ctx.access === "none") {
    const emptyVault: Record<AssetKind, AssetEntry[]> = {
      insurance: [], investments: [], gold: [], bank: [], property: [], vehicles: [],
      money_given: [], loans: [], personal_docs: [], legal: [], digital: [], contacts: [],
    };
    return NextResponse.json({ vault: emptyVault, people: [], access: "none" });
  }

  // Fetch all asset entries
  const entries = await q`
    SELECT id, kind, person_label, data FROM asset_entries
    WHERE household_owner_id = ${owner_id}
    ORDER BY kind, id
  `;

  // Fetch all people
  const people = await q`
    SELECT id, name, role, dob, notes FROM asset_people
    WHERE household_owner_id = ${owner_id}
    ORDER BY name
  `;

  // Group entries by kind
  const vault: Record<AssetKind, AssetEntry[]> = {
    insurance: [],
    investments: [],
    gold: [],
    bank: [],
    property: [],
    vehicles: [],
    money_given: [],
    loans: [],
    personal_docs: [],
    legal: [],
    digital: [],
    contacts: [],
  };

  for (const row of entries) {
    const kind = row.kind as AssetKind;
    if (kind in vault) {
      const raw = (row.data || {}) as Record<string, string>;
      const sourceUploadId = raw[UPLOAD_ID_KEY] || undefined;
      const values: Record<string, string> = {};
      for (const k of Object.keys(raw)) {
        if (k !== UPLOAD_ID_KEY) values[k] = raw[k];
      }
      vault[kind].push({
        id: String(row.id),
        kind,
        values,
        personId: row.person_label || undefined,
        sourceUploadId,
      });
    }
  }

  return NextResponse.json({
    vault,
    people: people.map((p: any) => ({
      id: String(p.id),
      name: p.name,
      role: p.role,
      dob: p.dob,
      notes: p.notes,
    })),
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  if (ctx.access !== "edit") {
    return NextResponse.json({ error: "Read-only access", code: "READ_ONLY" }, { status: 403 });
  }

  const body = await req.json();
  const { entries, people } = body;
  const q = sql();
  const owner_id = ctx.ownerId;

  try {
    // Clear and re-insert all entries
    await q`DELETE FROM asset_entries WHERE household_owner_id = ${owner_id}`;
    await q`DELETE FROM asset_people WHERE household_owner_id = ${owner_id}`;

    // Insert entries — stow sourceUploadId inside the data JSONB so the
    // delete-cascade from the Documents panel can find them later.
    for (const kind in entries) {
      for (const entry of entries[kind]) {
        const data: Record<string, unknown> = { ...(entry.values || {}) };
        if (entry.sourceUploadId) data[UPLOAD_ID_KEY] = entry.sourceUploadId;
        await q`
          INSERT INTO asset_entries (household_owner_id, kind, person_label, data, updated_by)
          VALUES (${owner_id}, ${kind}, ${entry.personId || ''}, ${JSON.stringify(data)}, ${user.id})
        `;
      }
    }

    // Insert people
    for (const person of people) {
      await q`
        INSERT INTO asset_people (household_owner_id, name, role, dob, notes, updated_by)
        VALUES (${owner_id}, ${person.name}, ${person.role}, ${person.dob}, ${person.notes}, ${user.id})
      `;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Vault save error:", error);
    return NextResponse.json({ error: "Failed to save vault" }, { status: 500 });
  }
}

/**
 * Delete every asset_entries row tagged with the given uploadId. Used by the
 * Documents panel when the user removes an Asset Vault CSV import — all
 * entries that import created should disappear with it.
 */
export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  if (ctx.access !== "edit") {
    return NextResponse.json({ error: "Read-only access", code: "READ_ONLY" }, { status: 403 });
  }

  const url = new URL(req.url);
  const uploadId = url.searchParams.get("uploadId");
  if (!uploadId) {
    return NextResponse.json({ error: "Missing uploadId", code: "BAD_PAYLOAD" }, { status: 400 });
  }

  const q = sql();
  try {
    const removed = (await q`
      DELETE FROM asset_entries
      WHERE household_owner_id = ${ctx.ownerId}
        AND data ->> ${UPLOAD_ID_KEY} = ${uploadId}
      RETURNING id
    `) as unknown as Array<{ id: number }>;
    return NextResponse.json({ ok: true, entriesRemoved: removed.length });
  } catch (error) {
    console.error("Vault delete error:", error);
    return NextResponse.json({ error: "Failed to delete vault entries" }, { status: 500 });
  }
}
