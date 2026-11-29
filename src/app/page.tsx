import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import Landing from "@/components/landing/Landing";

export const instant = false;

export default async function Home() {
  const user = await getSessionUser({ allowUnverified: true });
  if (user) redirect(isAdmin(user) ? "/admin" : "/dashboard");

  return <Landing />;
}
