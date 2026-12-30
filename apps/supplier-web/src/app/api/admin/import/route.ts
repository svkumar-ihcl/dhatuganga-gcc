import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { PROMO_TYPES } from "@/lib/catalog";
import {
  listAdminInventory,
  listAdminOffers,
  parseCsvText,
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
    const contentType = request.headers.get("content-type") ?? "";
    let type: "inventory" | "offers" = "inventory";
    let storeIdParam: string | null = null;
    let filename = "upload.csv";
    let csvText = "";
    let importSource: "csv" | "ocr" = "csv";
    let customSummary = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      type = formData.get("type") === "offers" ? "offers" : "inventory";
      storeIdParam = formData.get("storeId")
        ? String(formData.get("storeId"))
        : null;
      const file = formData.get("file");
      if (file && typeof file === "object" && "text" in file) {
        filename = (file as File).name || filename;
        csvText = await (file as File).text();
      } else {
        csvText = String(formData.get("csvText") ?? "");
      }
    } else {
      const body = (await request.json()) as {
        type?: string;
        storeId?: string;
        filename?: string;
        csvText?: string;
        source?: "csv" | "ocr";
        changeSummary?: string;
      };
      type = body.type === "offers" ? "offers" : "inventory";
      storeIdParam = body.storeId ?? null;
      filename = body.filename ?? filename;
      csvText = String(body.csvText ?? "");
      importSource = body.source === "ocr" ? "ocr" : "csv";
      customSummary = body.changeSummary?.trim() ?? "";
    }

    const rows = parseCsvText(csvText);
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "CSV file has no data rows." },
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

    const storeId = await resolveAdminStoreId(auth.session, storeIdParam);
    if (!storeId) {
      return NextResponse.json(
        { error: "No store assigned to this account." },
        { status: 400 }
      );
    }

    if (type === "inventory") {
      const [{ data: existingSkus }, { data: firstSup }] = await Promise.all([
        supabase.from("skus").select("id, barcode, name_en, supplier_id"),
        supabase.from("suppliers").select("id").limit(1).maybeSingle(),
      ]);

      const skuById = new Map<string, string>();
      const skuByBarcode = new Map<string, string>();
      const skuByName = new Map<string, string>();

      for (const s of existingSkus ?? []) {
        const id = String(s.id);
        skuById.set(id, id);
        if (s.barcode) skuByBarcode.set(String(s.barcode).toLowerCase(), id);
        if (s.name_en) skuByName.set(String(s.name_en).toLowerCase(), id);
      }

      const defaultSupplierId = firstSup?.id ? String(firstSup.id) : "";
      let importedCount = 0;

      for (const r of rows) {
        const nameEn = (r.name_en || r.name || r.sku_name || "").trim();
        const barcode = (r.barcode || "").trim();
        const rawSkuId = (r.sku_id || "").trim();
        const stockQty = Math.max(
          0,
          Number(r.current_stock_qty || r.qty || r.quantity || r.stock || 0)
        );
        const dailySales = Math.max(
          0,
          Number(r.avg_daily_sales_qty || r.daily_demand || r.daily_sales || 1)
        );
        const unitPrice = Math.max(
          0,
          Number(r.unit_price_aed || r.base_unit_price_aed || r.price || 0)
        );
        const unitLabel = (r.unit_label || r.unit || "unit").trim() || "unit";

        let resolvedSkuId =
          skuById.get(rawSkuId) ||
          (barcode ? skuByBarcode.get(barcode.toLowerCase()) : undefined) ||
          (nameEn ? skuByName.get(nameEn.toLowerCase()) : undefined);

        if (!resolvedSkuId && nameEn && defaultSupplierId) {
          const genBarcode =
            barcode || `CSV-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
          const { data: createdSku, error: skuErr } = await supabase
            .from("skus")
            .insert({
              supplier_id: defaultSupplierId,
              barcode: genBarcode,
              name_en: nameEn,
              name_ar: nameEn,
              brand: (r.brand || "Store Brand").trim(),
              category: (r.category || "General").trim(),
              unit_label: unitLabel,
              base_unit_price_aed: unitPrice > 0 ? unitPrice : 10,
              vat_rate: 5,
              active: true,
              warehouse_stock_qty: 500,
            })
            .select("id")
            .single();

          if (!skuErr && createdSku?.id) {
            resolvedSkuId = String(createdSku.id);
            skuById.set(resolvedSkuId, resolvedSkuId);
            skuByName.set(nameEn.toLowerCase(), resolvedSkuId);
          }
        }

        if (!resolvedSkuId) continue;

        const { data: existingInv } = await supabase
          .from("store_inventory")
          .select("id")
          .eq("store_id", storeId)
          .eq("sku_id", resolvedSkuId)
          .maybeSingle();

        if (existingInv?.id) {
          await supabase
            .from("store_inventory")
            .update({
              current_stock_qty: stockQty,
              avg_daily_sales_qty: dailySales,
            })
            .eq("id", existingInv.id);
        } else {
          await supabase.from("store_inventory").insert({
            store_id: storeId,
            sku_id: resolvedSkuId,
            current_stock_qty: stockQty,
            avg_daily_sales_qty: dailySales,
          });
        }
        importedCount++;
      }

      await Promise.all([
        supabase
          .from("import_batches")
          .insert({
            entity_type: "inventory",
            source: importSource ?? "csv",
            filename,
            row_count: importedCount,
            created_by: auth.session.email,
          })
          .then(() => undefined, () => undefined),
        recordInventoryVersion(supabase, {
          storeId,
          source: importSource ?? "csv",
          changeSummary:
            customSummary ||
            `${(importSource ?? "csv").toUpperCase()} import (${importedCount} materials from ${filename})`,
          createdBy: auth.session.email,
        }),
      ]);

      const data = await listAdminInventory(storeId);
      return NextResponse.json({
        importedCount,
        storeId,
        inventory: data.items,
      });
    }

    // Import offers
    const [{ data: existingSkus }, { data: firstSup }] = await Promise.all([
      supabase.from("skus").select("id, name_en, supplier_id"),
      supabase.from("suppliers").select("id").limit(1).maybeSingle(),
    ]);

    const skuById = new Map<string, { id: string; supplierId: string }>();
    const skuByName = new Map<string, { id: string; supplierId: string }>();
    for (const s of existingSkus ?? []) {
      const entry = {
        id: String(s.id),
        supplierId: String(s.supplier_id ?? firstSup?.id ?? ""),
      };
      skuById.set(entry.id, entry);
      if (s.name_en) skuByName.set(String(s.name_en).toLowerCase(), entry);
    }

    let importedCount = 0;
    for (const r of rows) {
      const skuMatch =
        skuById.get((r.sku_id || "").trim()) ||
        skuByName.get((r.sku_name || r.name_en || r.title || "").trim().toLowerCase());
      if (!skuMatch || !skuMatch.supplierId) continue;

      const promoType =
        (r.promo_type || "").toUpperCase() === PROMO_TYPES.NEW_BRAND_BONUS
          ? PROMO_TYPES.NEW_BRAND_BONUS
          : PROMO_TYPES.VOLUME_TIER;
      const triggerMinQty = Math.max(
        1,
        Number(r.trigger_min_qty || r.min_qty || 1)
      );
      const targetPromoQty = Math.max(
        triggerMinQty,
        Number(r.target_promo_qty || r.target_qty || triggerMinQty)
      );
      const discountPct = Math.min(
        80,
        Math.max(1, Number(r.discount_pct || r.discount || 5))
      );

      const promoRow = {
        ...(r.id ? { id: r.id.trim() } : {}),
        supplier_id: (r.supplier_id || skuMatch.supplierId).trim(),
        sku_id: skuMatch.id,
        promo_type: promoType,
        trigger_min_qty: triggerMinQty,
        target_promo_qty: targetPromoQty,
        discount_pct: discountPct,
        platform_commission_pct: 2.5,
        budget_remaining_aed: Math.max(
          0,
          Number(r.budget_remaining_aed || 5000)
        ),
        pitch_hint_en:
          (r.pitch_hint_en || "").trim() ||
          `CSV Offer: ${discountPct}% off at ${targetPromoQty} units`,
        active: String(r.active ?? "true").toLowerCase() !== "false",
        expires_at: r.expires_at ? r.expires_at.trim() : null,
      };

      const { error } = r.id
        ? await supabase
            .from("supplier_promotions")
            .upsert(promoRow, { onConflict: "id" })
        : await supabase.from("supplier_promotions").insert(promoRow);

      if (!error) importedCount++;
    }

    await Promise.all([
      supabase
        .from("import_batches")
        .insert({
          entity_type: "offers",
          source: importSource ?? "csv",
          filename,
          row_count: importedCount,
          created_by: auth.session.email,
        })
        .then(() => undefined, () => undefined),
      recordPromotionVersion(supabase, {
        storeId,
        source: importSource ?? "csv",
        changeSummary:
          customSummary ||
          `${(importSource ?? "csv").toUpperCase()} import (${importedCount} offers from ${filename})`,
        createdBy: auth.session.email,
      }),
    ]);

    const offers = await listAdminOffers();
    return NextResponse.json({ importedCount, offers });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to import CSV.",
      },
      { status: 500 }
    );
  }
}
