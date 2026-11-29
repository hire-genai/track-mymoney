import "server-only";
import { createHmac, createHash, randomBytes } from "node:crypto";

// Base32 (RFC 4648) alphabet used by Google Authenticator.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateBase32Secret(bytes = 20): string {
  const buf = randomBytes(bytes);
  let bits = "";
  for (const b of buf) bits += b.toString(2).padStart(8, "0");
  let out = "";
  for (let i = 0; i + 5 <= bits.length; i += 5) {
    out += B32[parseInt(bits.slice(i, i + 5), 2)];
  }
  return out;
}

function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = "";
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) continue;
    bits += idx.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

/** RFC 6238 TOTP with SHA-1, 6-digit codes, 30-s step. */
export function totpCode(base32Secret: string, atMs = Date.now()): string {
  const step = Math.floor(atMs / 1000 / 30);
  const counter = Buffer.alloc(8);
  // Node Buffer lacks BigInt64 on all targets; write hi/lo manually.
  counter.writeUInt32BE(Math.floor(step / 2 ** 32), 0);
  counter.writeUInt32BE(step % 2 ** 32, 4);
  const key = base32Decode(base32Secret);
  const hmac = createHmac("sha1", key).update(counter).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[off] & 0x7f) << 24) | ((hmac[off + 1] & 0xff) << 16) | ((hmac[off + 2] & 0xff) << 8) | (hmac[off + 3] & 0xff);
  return (bin % 1_000_000).toString().padStart(6, "0");
}

/** Accept the current window ±1 step to allow for clock skew. */
export function verifyTotp(base32Secret: string, code: string, atMs = Date.now()): boolean {
  const cleaned = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleaned)) return false;
  for (const delta of [-30_000, 0, 30_000]) {
    if (totpCode(base32Secret, atMs + delta) === cleaned) return true;
  }
  return false;
}

export function otpauthUrl(secret: string, account: string, issuer = "Track-MyMoney"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: "SHA1", digits: "6", period: "30" });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function generateBackupCodes(n = 10): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < n; i++) {
    const code = randomBytes(5).toString("hex"); // 10-char hex
    plain.push(code);
    hashes.push(hashBackupCode(code));
  }
  return { plain, hashes };
}

export function hashBackupCode(code: string): string {
  return createHash("sha256").update(code.trim().toLowerCase()).digest("hex");
}
