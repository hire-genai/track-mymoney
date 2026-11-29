import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadAdminOverview } from "@/lib/admin-data";
import { requireMfaVerifiedPage } from "@/lib/mfa-guard";
import AdminApp from "@/components/admin/AdminApp";

export const instant = false;

const BUILD_MARKER = "ADMIN_V3_" + Date.now();

export default async function AdminPage() {
  const user = await getSessionUser({ allowUnverified: true });

  // Server-side log so you can SEE this request hit the new code in your dev
  // terminal. If you don't see "[/admin]" lines in the terminal when visiting
  // /admin, the dev server is running stale compiled code.
  console.log(
    `[/admin] marker=${BUILD_MARKER} user=${user?.email ?? "(none)"} env_admins=${JSON.stringify(process.env.ADMIN_EMAILS ?? "(unset)")}`,
  );

  if (!user) {
    console.log("[/admin] → redirect /login?next=/admin (no session)");
    redirect("/login?next=/admin");
  }

  const rawEnv = process.env.ADMIN_EMAILS ?? "";
  const allow = rawEnv
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const sessionEmail = user.email.trim().toLowerCase();
  const matched = allow.includes(sessionEmail);

  console.log(
    `[/admin] session=${sessionEmail} allow=${JSON.stringify(allow)} matched=${matched}`,
  );

  if (!matched) {
    return (
      <div
        style={{
          maxWidth: 620,
          margin: "80px auto",
          padding: "32px",
          background: "#fff",
          border: "1px solid #dde4ec",
          borderRadius: 16,
          boxShadow: "0 4px 16px -4px rgba(13,17,23,0.12)",
          fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
          color: "#0d1117",
        }}
      >
        <div
          style={{
            fontSize: 11,
            textTransform: "uppercase",
            letterSpacing: "0.12em",
            color: "#b91c1c",
            fontWeight: 700,
            marginBottom: 6,
          }}
        >
          Admin access denied
        </div>
        <h1 style={{ margin: "0 0 12px", fontSize: "1.5rem", letterSpacing: "-0.02em" }}>
          Your email isn&apos;t on the admin allowlist
        </h1>

        <div
          style={{
            marginTop: 20,
            padding: 16,
            background: "#f8fafc",
            borderRadius: 12,
            fontSize: "0.85rem",
            lineHeight: 1.9,
            fontFamily: "ui-monospace, Menlo, Consolas, monospace",
          }}
        >
          <div>
            <strong>build marker:</strong> {BUILD_MARKER}
          </div>
          <div>
            <strong>session email (lowercased):</strong>{" "}
            <span style={{ color: "#047857" }}>{sessionEmail}</span>
          </div>
          <div>
            <strong>ADMIN_EMAILS parsed:</strong>{" "}
            {allow.length === 0 ? (
              <span style={{ color: "#b91c1c" }}>EMPTY / UNSET</span>
            ) : (
              <span style={{ color: "#047857" }}>
                [{allow.map((e) => `"${e}"`).join(", ")}]
              </span>
            )}
          </div>
          <div>
            <strong>match found:</strong>{" "}
            <span style={{ color: "#b91c1c" }}>false</span>
          </div>
        </div>

        <p style={{ marginTop: 16, fontSize: "0.88rem", color: "#5a6a7e", lineHeight: 1.6 }}>
          Add the session email above (exact string) to <code>ADMIN_EMAILS</code> in{" "}
          <code>.env</code>, then <strong>restart</strong> <code>npm run dev</code>.
          Next.js only reads env vars at startup.
        </p>

        <div style={{ marginTop: 24, display: "flex", gap: 10 }}>
          <Link
            href="/dashboard"
            style={{
              padding: "10px 16px",
              borderRadius: 10,
              background: "#059669",
              color: "#fff",
              textDecoration: "none",
              fontWeight: 600,
              fontSize: "0.88rem",
            }}
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    );
  }

  console.log("[/admin] granted. loading overview…");
  await requireMfaVerifiedPage(user);
  const overview = await loadAdminOverview();
  return <AdminApp user={user} overview={overview} />;
}
