import Link from "next/link";
import { redirect } from "next/navigation";
import { PortalNav } from "@/components/PortalNav";
import { StoreSimulatorClient } from "@/components/StoreSimulatorClient";
import { getServerSession } from "@/lib/auth";
import { getStoreDashboardData } from "@/lib/storeService";
import { listStoreWishlist } from "@/lib/wishlistService";

export const dynamic = "force-dynamic";

export default async function BaqalaStorePage() {
  const sessionUser = await getServerSession();
  if (!sessionUser) {
    redirect("/login?next=/store");
  }

  if (sessionUser.role !== "store_owner" && sessionUser.role !== "superadmin") {
    return (
      <div className="portal-shell">
        <header className="topbar">
          <div>
            <span className="brand-eyebrow">RBAC Protected</span>
            <h1>Store &amp; Voice AI Access Restricted</h1>
          </div>
          <PortalNav activePath="/store" sessionUser={sessionUser} />
        </header>
        <div className="card">
          <div className="alert alert-error">
            Signed in as <strong>{sessionUser.email}</strong> ({sessionUser.role}).
            Only <code>store_owner</code> or <code>superadmin</code> accounts
            can access `/store`.
          </div>
          <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link href="/supplier" className="nav-link nav-link-active">
              Go to Supplier Portal
            </Link>
            <Link href="/login?next=/store" className="nav-link">
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const initialData = await getStoreDashboardData(
    sessionUser.role === "store_owner"
      ? sessionUser.storeId ?? undefined
      : undefined
  );
  const initialWishlist = await listStoreWishlist(initialData.selectedStore.id);

  return (
    <StoreSimulatorClient
      initialData={initialData}
      sessionUser={sessionUser}
      initialWishlist={initialWishlist.items}
      wishlistTableReady={initialWishlist.tableReady}
    />
  );
}
