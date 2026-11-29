import "server-only";
import { ensureSchema, sql } from "./db";

export type AssetAccess = "view" | "edit" | "none";

export interface HouseholdContext {
  ownerId: number;             // the Initiator's user id
  viewerIsPartner: boolean;    // true when viewer accepted an invite
  access: AssetAccess;         // viewer's effective access
}

/**
 * Resolve who owns the household's shared Asset Vault for the given viewer.
 * - Initiator (or solo user): ownerId = userId, access = "edit".
 * - Partner-side: ownerId = Initiator's id, access = Initiator's
 *   `partner_asset_access` value.
 */
export async function getHouseholdContext(userId: number): Promise<HouseholdContext> {
  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT me.partner_user_id, me.partner_asset_access AS my_access,
           p.partner_asset_access AS initiator_access
    FROM users me
    LEFT JOIN users p ON p.id = me.partner_user_id
    WHERE me.id = ${userId}
  `) as unknown as Array<{ partner_user_id: number | null; my_access: string | null; initiator_access: string | null }>;
  const r = rows[0];
  if (!r || !r.partner_user_id) {
    return { ownerId: userId, viewerIsPartner: false, access: "edit" };
  }
  // Is this user the partner-side? Check whether an accepted invite TO them exists.
  const partnerSide = (await q`
    SELECT 1 FROM partner_invites i
    JOIN users u ON u.id = i.from_user_id
    WHERE i.accepted_at IS NOT NULL
      AND i.revoked_at IS NULL
      AND u.id = ${r.partner_user_id}
      AND i.from_user_id = ${r.partner_user_id}
    LIMIT 1
  `) as unknown as Array<{ "?column?": number }>;
  const isPartner = partnerSide.length > 0;
  if (!isPartner) {
    // Initiator side — their own assets, full access.
    return { ownerId: userId, viewerIsPartner: false, access: "edit" };
  }
  const access = (r.initiator_access === "edit" || r.initiator_access === "none") ? r.initiator_access as AssetAccess : "view";
  return { ownerId: r.partner_user_id, viewerIsPartner: true, access };
}
