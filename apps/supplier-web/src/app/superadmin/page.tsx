import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  SuperadminClient,
  type SuperadminStoreRow,
  type SuperadminUserRow,
} from "@/components/SuperadminClient";
import { PortalNav } from "@/components/PortalNav";

export const dynamic = "force-dynamic";

export default async function SuperadminPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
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
            <Link href="/login" className="nav-link">
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const supabase = getSupabaseAdminClient();
  let users: SuperadminUserRow[] = [];
  let stores: SuperadminStoreRow[] = [];

  if (supabase) {
    const [{ data: uData }, { data: sData }] = await Promise.all([
      supabase
        .from("app_users")
        .select(
          "id, email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active, created_at, stores(id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number)"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("stores")
        .select(
          "id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number"
        )
        .order("name", { ascending: true }),
    ]);

    users = (uData ?? []) as unknown as SuperadminUserRow[];
    stores = (sData ?? []) as unknown as SuperadminStoreRow[];
  }

  return (
    <SuperadminClient
      sessionUser={session}
      initialUsers={users}
      initialStores={stores}
    />
  );
}
