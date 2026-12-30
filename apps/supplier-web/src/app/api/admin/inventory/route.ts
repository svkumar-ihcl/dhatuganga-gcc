import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import {
  listAdminInventory,
  recordInventoryVersion,
  resolveAdminStoreId,
} from "@/lib/adminPortalService";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const requestedStoreId = request.nextUrl.searchParams.get("storeId");
    const storeId = await resolveAdminStoreId(auth.session, requestedStoreId);
    if (!storeId) {
      return NextResponse.json(
        { error: "No store assigned to this account." },
        { status: 400 }
      );
    }

    const data = await listAdminInventory(storeId);
    return NextResponse.json({ storeId, ...data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load inventory.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      storeId?: string;
      skuId?: string;
      nameEn?: string;
      brand?: string;
      category?: string;
      unitLabel?: string;
      unitPriceAed?: number;
      barcode?: string;
      supplierId?: string;
      currentStockQty?: number;
      avgDailySalesQty?: number;
      source?: "manual" | "csv" | "ocr";
      changeSummary?: string;
    };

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

    const currentStockQty = Math.max(0, Number(body.currentStockQty ?? 0));
    const avgDailySalesQty = Math.max(0, Number(body.avgDailySalesQty ?? 1));
    let skuId = String(body.skuId ?? "").trim();

    if (!skuId) {
      const nameEn = String(body.nameEn ?? "").trim();
      const unitLabel = String(body.unitLabel ?? "unit").trim() || "unit";
      const unitPriceAed = Math.max(0, Number(body.unitPriceAed ?? 0));
      if (!nameEn || unitPriceAed <= 0) {
        return NextResponse.json(
          { error: "Select an existing SKU or provide Material Name and Unit Price > 0." },
          { status: 400 }
        );
      }

      let supplierId = String(body.supplierId ?? "").trim();
      if (!supplierId) {
        const { data: firstSup } = await supabase
          .from("suppliers")
          .select("id")
          .limit(1)
          .maybeSingle();
        supplierId = firstSup?.id ? String(firstSup.id) : "";
      }
      if (!supplierId) {
        return NextResponse.json(
          { error: "No supplier found to attach new SKU." },
          { status: 400 }
        );
      }

      const barcode =
        String(body.barcode ?? "").trim() ||
        `DG-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      const { data: createdSku, error: skuErr } = await supabase
        .from("skus")
        .insert({
          supplier_id: supplierId,
          barcode,
          name_en: nameEn,
          name_ar: nameEn,
          brand: String(body.brand ?? "").trim() || "Store Brand",
          category: String(body.category ?? "").trim() || "General",
          unit_label: unitLabel,
          base_unit_price_aed: unitPriceAed,
          vat_rate: 5,
          active: true,
          warehouse_stock_qty: 500,
        })
        .select("id")
        .single();

      if (skuErr) throw skuErr;
      skuId = String(createdSku.id);
    }

    // Check if store_inventory already has this store_id + sku_id
    const { data: existingInv } = await supabase
      .from("store_inventory")
      .select("id")
      .eq("store_id", storeId)
      .eq("sku_id", skuId)
      .maybeSingle();

    if (existingInv?.id) {
      const { error: updErr } = await supabase
        .from("store_inventory")
        .update({
          current_stock_qty: currentStockQty,
          avg_daily_sales_qty: avgDailySalesQty,
        })
        .eq("id", existingInv.id);
      if (updErr) throw updErr;
    } else {
      const { error: insErr } = await supabase.from("store_inventory").insert({
        store_id: storeId,
        sku_id: skuId,
        current_stock_qty: currentStockQty,
        avg_daily_sales_qty: avgDailySalesQty,
      });
      if (insErr) throw insErr;
    }

    await recordInventoryVersion(supabase, {
      storeId,
      source: body.source ?? "manual",
      changeSummary:
        body.changeSummary ||
        `Added/updated material stock (${currentStockQty} units)`,
      createdBy: auth.session.email,
    });

    const data = await listAdminInventory(storeId);
    return NextResponse.json({ storeId, ...data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save material.",
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as {
      id?: string;
      storeId?: string;
      skuId?: string;
      nameEn?: string;
      unitLabel?: string;
      unitPriceAed?: number;
      currentStockQty?: number;
      avgDailySalesQty?: number;
    };

    const id = String(body.id ?? "").trim();
    if (!id) {
      return NextResponse.json(
        { error: "Inventory row id is required." },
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

    const { error: updErr } = await supabase
      .from("store_inventory")
      .update({
        current_stock_qty: Math.max(0, Number(body.currentStockQty ?? 0)),
        avg_daily_sales_qty: Math.max(0, Number(body.avgDailySalesQty ?? 0)),
      })
      .eq("id", id)
      .eq("store_id", storeId);

    if (updErr) throw updErr;

    if (body.skuId && (body.nameEn || body.unitPriceAed !== undefined || body.unitLabel)) {
      const skuPatch: Record<string, unknown> = {};
      if (body.nameEn?.trim()) skuPatch.name_en = body.nameEn.trim();
      if (body.unitLabel?.trim()) skuPatch.unit_label = body.unitLabel.trim();
      if (body.unitPriceAed !== undefined && Number(body.unitPriceAed) > 0) {
        skuPatch.base_unit_price_aed = Number(body.unitPriceAed);
      }
      if (Object.keys(skuPatch).length > 0) {
        await supabase.from("skus").update(skuPatch).eq("id", body.skuId);
      }
    }

    await recordInventoryVersion(supabase, {
      storeId,
      source: "manual",
      changeSummary: `Updated ${body.nameEn ?? "material"} stock to ${Number(
        body.currentStockQty ?? 0
      )}`,
      createdBy: auth.session.email,
    });

    const data = await listAdminInventory(storeId);
    return NextResponse.json({ storeId, ...data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update material.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const id = request.nextUrl.searchParams.get("id")?.trim();
    const requestedStoreId = request.nextUrl.searchParams.get("storeId");
    if (!id) {
      return NextResponse.json(
        { error: "Inventory id is required." },
        { status: 400 }
      );
    }

    const storeId = await resolveAdminStoreId(auth.session, requestedStoreId);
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

    const { error } = await supabase
      .from("store_inventory")
      .delete()
      .eq("id", id)
      .eq("store_id", storeId);

    if (error) throw error;

    await recordInventoryVersion(supabase, {
      storeId,
      source: "manual",
      changeSummary: `Removed material entry ${id.slice(0, 8)}`,
      createdBy: auth.session.email,
    });

    const data = await listAdminInventory(storeId);
    return NextResponse.json({ storeId, ...data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to delete material.",
      },
      { status: 500 }
    );
  }
}
