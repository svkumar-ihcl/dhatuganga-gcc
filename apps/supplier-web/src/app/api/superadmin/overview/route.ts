import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { getSuperadminOverview } from "@/lib/superadminService";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiRole(["superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const overview = await getSuperadminOverview();
    return NextResponse.json(overview);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load executive overview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
