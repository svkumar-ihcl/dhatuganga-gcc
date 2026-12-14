import Link from "next/link";
import { redirect } from "next/navigation";
import { PortalNav } from "@/components/PortalNav";
import { SuperadminClient } from "@/components/SuperadminClient";
import { getServerSession } from "@/lib/auth";
import { getSuperadminOverview } from "@/lib/superadminService";

export const dynamic = "force-dynamic";

export default async function SuperadminPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login?next=/superadmin");
  }

  if (session.role !== "superadmin") {
    return (
      <div className="portal-shell">
        <header className="topbar">
          <div>
            <span className="brand-eyebrow">RBAC Protected</span>
            <h1>Superadmin Access Required</h1>
          </div>
          <PortalNav activePath="/superadmin" sessionUser={session} />
        </header>
        <div className="card">
          <div className="alert alert-error">
            Signed in as <strong>{session.email}</strong> ({session.role}).
            Only <code>superadmin</code> accounts can access `/superadmin`.
          </div>
          <div style={{ marginTop: 14 }}>
            <Link href="/login?next=/superadmin" className="nav-link">
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const overview = await getSuperadminOverview();

  return (
    <SuperadminClient sessionUser={session} initialOverview={overview} />
  );
}
