import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  listAdminVersions,
  resolveAdminStoreId,
} from "@/lib/adminPortalService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const typeParam = request.nextUrl.searchParams.get("type");
    const type =
      typeParam === "inventory" || typeParam === "offers" ? typeParam : "all";
    const requestedStoreId = request.nextUrl.searchParams.get("storeId");
    const storeId = await resolveAdminStoreId(auth.session, requestedStoreId);

    if (!storeId) {
      return NextResponse.json(
        { error: "No store assigned to this account." },
        { status: 400 }
      );
    }

    const result = await listAdminVersions({ type, storeId });
    return NextResponse.json({ storeId, ...result });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load version history.",
      },
      { status: 500 }
    );
  }
}
