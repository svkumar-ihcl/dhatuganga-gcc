import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  listAdminInventory,
  listAdminOffers,
  listAdminVersions,
  recordInventoryVersion,
  recordPromotionVersion,
  resolveAdminStoreId,
} from "@/lib/adminPortalService";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      versionId?: string;
      entityType?: "inventory" | "offers";
      storeId?: string;
    };

    const versionId = String(body.versionId ?? "").trim();
    const entityType = body.entityType === "offers" ? "offers" : "inventory";
    if (!versionId) {
      return NextResponse.json(
        { error: "versionId is required." },
        { status: 400 }
      );
    }

    const storeId = await resolveAdminStoreId(auth.session, body.storeId);
    if (!storeId) {
      return NextResponse.json(
        { error: "No store assigned to this account." },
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

    if (entityType === "inventory") {
      const { data: verRow, error: verErr } = await supabase
        .from("inventory_versions")
        .select("*")
        .eq("id", versionId)
        .eq("store_id", storeId)
        .maybeSingle();

      if (verErr) throw verErr;
      if (!verRow) {
        return NextResponse.json(
          { error: "Inventory version not found." },
          { status: 404 }
        );
      }

      const snapshot = Array.isArray(verRow.snapshot_json)
        ? (verRow.snapshot_json as Array<Record<string, unknown>>)
        : [];

      // Replace store_inventory rows for this store with the exact snapshot
      await supabase.from("store_inventory").delete().eq("store_id", storeId);

      if (snapshot.length > 0) {
        const rowsToInsert = snapshot.map((item) => ({
          ...(item.id ? { id: String(item.id) } : {}),
          store_id: storeId,
          sku_id: String(item.sku_id),
          current_stock_qty: Number(item.current_stock_qty ?? 0),
          avg_daily_sales_qty: Number(item.avg_daily_sales_qty ?? 0),
        }));
        const { error: insErr } = await supabase
          .from("store_inventory")
          .upsert(rowsToInsert, { onConflict: "id" });
        if (insErr) throw insErr;
      }

      await recordInventoryVersion(supabase, {
        storeId,
        source: "restore",
        changeSummary: `Restored inventory to v${verRow.version_number}`,
        createdBy: auth.session.email,
      });

      const [invData, verData] = await Promise.all([
        listAdminInventory(storeId),
        listAdminVersions({ type: "all", storeId }),
      ]);

      return NextResponse.json({
        restored: "inventory",
        inventory: invData.items,
        versions: verData.versions,
      });
    }

    // Restore offers snapshot
    const { data: verRow, error: verErr } = await supabase
      .from("promotion_versions")
      .select("*")
      .eq("id", versionId)
      .maybeSingle();

    if (verErr) throw verErr;
    if (!verRow) {
      return NextResponse.json(
        { error: "Offer version not found." },
        { status: 404 }
      );
    }

    const snapshot = Array.isArray(verRow.snapshot_json)
      ? (verRow.snapshot_json as Array<Record<string, unknown>>)
      : [];

    if (snapshot.length > 0) {
      const rowsToUpsert = snapshot.map((item) => ({
        id: String(item.id),
        supplier_id: String(item.supplier_id),
        sku_id: String(item.sku_id),
        promo_type: String(item.promo_type ?? "VOLUME_TIER"),
        trigger_min_qty: Number(item.trigger_min_qty ?? 1),
        target_promo_qty: Number(item.target_promo_qty ?? 1),
        discount_pct: Number(item.discount_pct ?? 5),
        platform_commission_pct: Number(item.platform_commission_pct ?? 2.5),
        budget_remaining_aed: Number(item.budget_remaining_aed ?? 5000),
        pitch_hint_en: String(item.pitch_hint_en ?? ""),
        active: Boolean(item.active),
        expires_at: item.expires_at ? String(item.expires_at) : null,
      }));
      const { error: upsertErr } = await supabase
        .from("supplier_promotions")
        .upsert(rowsToUpsert, { onConflict: "id" });
      if (upsertErr) throw upsertErr;
    }

    await recordPromotionVersion(supabase, {
      storeId,
      source: "restore",
      changeSummary: `Restored offers to v${verRow.version_number}`,
      createdBy: auth.session.email,
    });

    const [offers, verData] = await Promise.all([
      listAdminOffers(),
      listAdminVersions({ type: "all", storeId }),
    ]);

    return NextResponse.json({
      restored: "offers",
      offers,
      versions: verData.versions,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to restore version.",
      },
      { status: 500 }
    );
  }
}
