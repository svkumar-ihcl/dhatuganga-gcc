import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { PROMO_TYPES, PromoType } from "@/lib/catalog";
import { calculateTierPromotionImpact } from "@/lib/pricing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { resolveActiveSupplierId } from "@/lib/supplierService";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const activeSupplierId = await resolveActiveSupplierId(
    auth.session,
    searchParams.get("supplierId")
  );

  const [{ data: promos }, { data: skus }] = await Promise.all([
    supabase
      .from("supplier_promotions")
      .select(
        "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, platform_commission_pct, budget_remaining_aed, pitch_hint_en, active, skus(id, barcode, name_en, brand, unit_label, base_unit_price_aed)"
      )
      .eq("supplier_id", activeSupplierId),
    supabase
      .from("skus")
      .select("*")
      .eq("supplier_id", activeSupplierId)
      .order("name_en", { ascending: true }),
  ]);

  return NextResponse.json({
    currency: "AED",
    vatRate: 0.05,
    storageMode: "supabase",
    supplierId: activeSupplierId,
    skus: skus ?? [],
    promotions: promos ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const targetSkuCode = String(
      body.targetSkuId ?? body.targetSkuCode ?? ""
    ).trim();
    const triggerQty = Number(body.triggerQty);
    const promoQty = Number(body.promoQty);
    const discountPct = Number(body.discountPct);
    const promoType: PromoType =
      body.promoType === PROMO_TYPES.NEW_BRAND_BONUS
        ? PROMO_TYPES.NEW_BRAND_BONUS
        : PROMO_TYPES.VOLUME_TIER;
    const budgetAed = Number(body.budgetAed ?? 5000);
    const promoHeadline =
      typeof body.promoHeadline === "string" ? body.promoHeadline.trim() : "";

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 500 }
      );
    }

    const activeSupplierId = await resolveActiveSupplierId(
      auth.session,
      typeof body.supplierId === "string" ? body.supplierId : null
    );

    // Look up SKU by id or barcode
    const { data: skuRows, error: skuErr } = await supabase
      .from("skus")
      .select("id, supplier_id, barcode, name_en, brand, unit_label, base_unit_price_aed")
      .or(`id.eq.${targetSkuCode},barcode.eq.${targetSkuCode}`)
      .limit(1);

    if (skuErr) throw skuErr;
    const skuRow = skuRows?.[0];
    if (!skuRow) {
      return NextResponse.json(
        { error: "Selected Target SKU was not found." },
        { status: 400 }
      );
    }

    if (String(skuRow.supplier_id) !== activeSupplierId) {
      return NextResponse.json(
        {
          error:
            "Forbidden: you can only create promotions for SKUs belonging to your supplier account.",
        },
        { status: 403 }
      );
    }

    if (!Number.isInteger(triggerQty) || triggerQty <= 0) {
      return NextResponse.json(
        { error: "Trigger Qty must be a positive whole number." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(promoQty) || promoQty <= triggerQty) {
      return NextResponse.json(
        { error: "Promo Qty must be a whole number greater than Trigger Qty." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(discountPct) || discountPct <= 0 || discountPct > 50) {
      return NextResponse.json(
        { error: "Discount % must be between 0.5% and 50%." },
        { status: 400 }
      );
    }

    const unitPriceAed = Number(skuRow.base_unit_price_aed);
    const pricingImpact = calculateTierPromotionImpact({
      unitPriceAed,
      triggerQty,
      promoQty,
      discountPct,
    });

    const headline =
      promoHeadline ||
      `Step up ${triggerQty} -> ${promoQty} ${String(skuRow.unit_label)} ${String(
        skuRow.name_en
      )} for ${discountPct}% off`;

    const { data: created, error: insErr } = await supabase
      .from("supplier_promotions")
      .insert({
        supplier_id: activeSupplierId,
        sku_id: skuRow.id,
        promo_type: promoType,
        trigger_min_qty: triggerQty,
        target_promo_qty: promoQty,
        discount_pct: discountPct,
        bonus_free_units: 0,
        platform_commission_pct: 2.5,
        budget_remaining_aed: Number.isFinite(budgetAed) && budgetAed > 0 ? budgetAed : 5000,
        pitch_hint_en: headline,
        active: true,
      })
      .select(
        "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, platform_commission_pct, budget_remaining_aed, pitch_hint_en, active"
      )
      .single();

    if (insErr || !created) {
      throw insErr ?? new Error("Failed to insert promotion.");
    }

    return NextResponse.json(
      {
        promotion: {
          id: String(created.id),
          supplierId: String(created.supplier_id),
          skuId: String(created.sku_id),
          skuCode: String(skuRow.barcode ?? skuRow.id),
          skuName: String(skuRow.name_en),
          brand: String(skuRow.brand),
          unitLabel: String(skuRow.unit_label),
          unitPriceAed,
          promoType,
          triggerMinQty: Number(created.trigger_min_qty),
          targetPromoQty: Number(created.target_promo_qty),
          discountPct: Number(created.discount_pct),
          platformCommissionPct: Number(created.platform_commission_pct ?? 2.5),
          budgetRemainingAed: Number(created.budget_remaining_aed ?? 5000),
          pitchHintEn: String(created.pitch_hint_en ?? headline),
          active: Boolean(created.active),
        },
        pricingImpact,
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create volume promotion.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
