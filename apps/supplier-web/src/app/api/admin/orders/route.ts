import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { aedToFils, filsToAed } from "@/lib/pricing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

function isTodayInGst(isoDate: string): boolean {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date(isoDate)) === formatter.format(new Date());
}

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "store_owner" && session.role !== "superadmin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  // Store owners are strictly scoped to their own store_id.
  let targetStoreId =
    session.role === "store_owner"
      ? session.storeId
      : searchParams.get("storeId") ?? session.storeId;

  if (!targetStoreId && session.role === "superadmin") {
    const { data: firstStore } = await supabase
      .from("stores")
      .select("id")
      .order("name", { ascending: true })
      .limit(1)
      .maybeSingle();
    targetStoreId = firstStore?.id ? String(firstStore.id) : null;
  }

  if (!targetStoreId) {
    return NextResponse.json(
      { error: "No store linked to this account." },
      { status: 400 }
    );
  }

  const [{ data: store, error: sErr }, { data: orders, error: oErr }] =
    await Promise.all([
      supabase
        .from("stores")
        .select("id, name, owner_name, emirate, area, phone_e164, next_order_number")
        .eq("id", targetStoreId)
        .single(),
      supabase
        .from("orders")
        .select(
          "id, store_order_number, store_id, source_channel, status, fulfillment_status, customer_name, customer_phone, subtotal_aed, discount_aed, vat_aed, total_aed, created_at, order_items(id, sku_id, qty, unit_price_aed, discount_aed, line_total_aed, skus(name_en, brand, unit_label))"
        )
        .eq("store_id", targetStoreId)
        .order("store_order_number", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

  if (sErr) {
    return NextResponse.json({ error: sErr.message }, { status: 500 });
  }
  if (oErr) {
    return NextResponse.json({ error: oErr.message }, { status: 500 });
  }

  const orderRows = (orders ?? []) as Array<Record<string, unknown>>;

  let revenueExclVatFils = 0;
  let revenueInclVatFils = 0;
  let activeTodayCount = 0;
  let pendingFulfillmentCount = 0;

  for (const o of orderRows) {
    const subtotalFils = aedToFils(Number(o.subtotal_aed ?? 0));
    const discountFils = aedToFils(Number(o.discount_aed ?? 0));
    const totalFils = aedToFils(Number(o.total_aed ?? 0));
    revenueExclVatFils += subtotalFils - discountFils;
    revenueInclVatFils += totalFils;

    if (o.created_at && isTodayInGst(String(o.created_at))) {
      activeTodayCount++;
    }
    if (String(o.fulfillment_status ?? "confirmed") !== "delivered") {
      pendingFulfillmentCount++;
    }
  }

  return NextResponse.json({
    store,
    kpis: {
      totalOrders: orderRows.length,
      revenueExclVatAed: filsToAed(revenueExclVatFils),
      revenueInclVatAed: filsToAed(revenueInclVatFils),
      activeTodayCount,
      pendingFulfillmentCount,
    },
    orders: orderRows,
  });
}
