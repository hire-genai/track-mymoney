import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";

type AssetKind =
  | "insurance" | "investments" | "gold" | "bank" | "property" | "vehicles"
  | "money_given" | "loans" | "personal_docs" | "legal" | "digital" | "contacts";

interface AssetEntry {
  id?: string;
  kind: AssetKind;
  values: Record<string, string>;
  personId?: string;
}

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

  const q = sql();
  const owner_id = user.id;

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
      vault[kind].push({
        id: String(row.id),
        kind,
        values: row.data || {},
        personId: row.person_label || undefined,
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

  const body = await req.json();
  const { entries, people } = body;
  const q = sql();
  const owner_id = user.id;

  try {
    // Clear and re-insert all entries
    await q`DELETE FROM asset_entries WHERE household_owner_id = ${owner_id}`;
    await q`DELETE FROM asset_people WHERE household_owner_id = ${owner_id}`;

    // Insert entries
    for (const kind in entries) {
      for (const entry of entries[kind]) {
        await q`
          INSERT INTO asset_entries (household_owner_id, kind, person_label, data, updated_by)
          VALUES (${owner_id}, ${kind}, ${entry.personId || ''}, ${JSON.stringify(entry.values)}, ${user.id})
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
