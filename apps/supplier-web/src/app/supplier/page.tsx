import Link from "next/link";
import { redirect } from "next/navigation";
import { PortalNav } from "@/components/PortalNav";
import { SupplierPortalClient } from "@/components/SupplierPortalClient";
import { getServerSession } from "@/lib/auth";
import { listVolumePromotions } from "@/lib/promotionsStore";

export const dynamic = "force-dynamic";

export default async function SupplierPortalPage() {
  const sessionUser = await getServerSession();
  if (!sessionUser) {
    redirect("/login?next=/supplier");
  }

  if (sessionUser.role !== "supplier" && sessionUser.role !== "superadmin") {
    return (
      <div className="portal-shell">
        <header className="topbar">
          <div>
            <span className="brand-eyebrow">RBAC Protected</span>
            <h1>Supplier Portal Access Restricted</h1>
          </div>
          <PortalNav activePath="/supplier" sessionUser={sessionUser} />
        </header>
        <div className="card">
          <div className="alert alert-error">
            Signed in as <strong>{sessionUser.email}</strong> ({sessionUser.role}).
            Only <code>supplier</code> or <code>superadmin</code> accounts can
            manage promotions and bulk SKU uploads.
          </div>
          <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link href="/admin" className="nav-link nav-link-active">
              Go to Store Admin
            </Link>
            <Link href="/store" className="nav-link">
              Go to Store &amp; Voice AI
            </Link>
            <Link href="/login?next=/supplier" className="nav-link">
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { promotions, skus, storageMode, storageError } =
    await listVolumePromotions();

  return (
    <SupplierPortalClient
      initialPromotions={promotions}
      skus={skus}
      initialStorageMode={storageMode}
      initialStorageError={storageError}
      sessionUser={sessionUser}
    />
  );
}
