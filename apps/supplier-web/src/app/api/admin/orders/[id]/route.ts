import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = [
  "confirmed",
  "packed",
  "out_for_delivery",
  "delivered",
] as const;

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "store_owner" && session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { fulfillmentStatus?: string };
    const nextStatus = String(body.fulfillmentStatus ?? "").trim();

    if (
      !ALLOWED_STATUSES.includes(
        nextStatus as (typeof ALLOWED_STATUSES)[number]
      )
    ) {
      return NextResponse.json(
        {
          error: `fulfillmentStatus must be one of: ${ALLOWED_STATUSES.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
    }

    let query = supabase
      .from("orders")
      .update({ fulfillment_status: nextStatus })
      .eq("id", context.params.id);

    // Strictly scope store_owner updates to their own store_id.
    if (session.role === "store_owner") {
      if (!session.storeId) {
        return NextResponse.json(
          { error: "No store linked to this account." },
          { status: 403 }
        );
      }
      query = query.eq("store_id", session.storeId);
    }

    const { data, error } = await query
      .select("id, store_order_number, fulfillment_status")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: "Order not found or access denied." },
        { status: 404 }
      );
    }

    return NextResponse.json({ order: data });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update fulfillment status.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
