import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadAdminOverview } from "@/lib/admin-data";
import { requireMfaVerifiedPage } from "@/lib/mfa-guard";
import AdminApp from "@/components/admin/AdminApp";

export const instant = false;

export default async function AdminPage() {
  const user = await getSessionUser({ allowUnverified: true });

  if (!user) {
    redirect("/login?next=/admin");
  }

  if (!isAdmin(user)) {
    return (
      <div
        style={{
          maxWidth: 480,
          margin: "80px auto",
          padding: "32px",
          background: "#fff",
          border: "1px solid #dde4ec",
          borderRadius: 16,
          boxShadow: "0 4px 16px -4px rgba(13,17,23,0.12)",
          fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
          color: "#0d1117",
          textAlign: "center",
        }}
      >
        <div
          style={{
            fontSize: 11,
            textTransform: "uppercase",
            letterSpacing: "0.12em",
            color: "#b91c1c",
            fontWeight: 700,
            marginBottom: 10,
          }}
        >
          Access denied
        </div>
        <h1 style={{ margin: "0 0 20px", fontSize: "1.25rem", letterSpacing: "-0.01em" }}>
          This page is restricted for you.
        </h1>
        <Link
          href="/dashboard"
          style={{
            display: "inline-block",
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
    );
  }

  await requireMfaVerifiedPage(user, "/admin");
  const overview = await loadAdminOverview();
  return <AdminApp user={user} overview={overview} />;
}
