import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { resolveActiveSupplierId } from "@/lib/supplierService";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      isActive?: unknown;
      supplierId?: string;
    };
    if (typeof body.isActive !== "boolean") {
      return NextResponse.json(
        { error: "Boolean field `isActive` is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 500 }
      );
    }

    let query = supabase
      .from("supplier_promotions")
      .update({ active: body.isActive })
      .eq("id", context.params.id);

    if (auth.session.role === "supplier") {
      const activeSupplierId = await resolveActiveSupplierId(auth.session);
      query = query.eq("supplier_id", activeSupplierId);
    }

    const { data, error } = await query
      .select("id, supplier_id, active")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json(
        { error: "Promotion not found or access denied." },
        { status: 404 }
      );
    }

    return NextResponse.json({ promotion: data });
  } catch {
    return NextResponse.json(
      { error: "Failed to update promotion status." },
      { status: 400 }
    );
  }
}
