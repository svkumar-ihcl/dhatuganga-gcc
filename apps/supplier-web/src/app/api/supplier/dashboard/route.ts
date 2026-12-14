import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { getSupplierDashboardData } from "@/lib/supplierService";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const requestedSupplierId = searchParams.get("supplierId");
    const dashboard = await getSupplierDashboardData(
      auth.session,
      requestedSupplierId
    );
    return NextResponse.json(dashboard);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load supplier dashboard.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
