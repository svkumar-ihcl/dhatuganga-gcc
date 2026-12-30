import { NextRequest, NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { PROMO_TYPES } from "@/lib/catalog";
import {
  listAdminOffers,
  recordPromotionVersion,
  resolveAdminStoreId,
} from "@/lib/adminPortalService";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiRole(["store_owner", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const offers = await listAdminOffers();
    return NextResponse.json({ offers });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to load offers.",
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
      supplierId?: string;
      promoType?: string;
      triggerMinQty?: number;
      targetPromoQty?: number;
      discountPct?: number;
      platformCommissionPct?: number;
      budgetRemainingAed?: number;
      pitchHintEn?: string;
      active?: boolean;
      expiresAt?: string | null;
      source?: "manual" | "csv" | "ocr";
      changeSummary?: string;
    };

    const skuId = String(body.skuId ?? "").trim();
    if (!skuId) {
      return NextResponse.json(
        { error: "skuId is required to create an offer." },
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

    let supplierId = String(body.supplierId ?? "").trim();
    if (!supplierId) {
      const { data: skuRow } = await supabase
        .from("skus")
        .select("supplier_id")
        .eq("id", skuId)
        .maybeSingle();
      supplierId = skuRow?.supplier_id ? String(skuRow.supplier_id) : "";
    }
    if (!supplierId) {
      return NextResponse.json(
        { error: "Could not resolve supplier for selected SKU." },
        { status: 400 }
      );
    }

    const promoType =
      body.promoType === PROMO_TYPES.NEW_BRAND_BONUS
        ? PROMO_TYPES.NEW_BRAND_BONUS
        : PROMO_TYPES.VOLUME_TIER;

    const triggerMinQty = Math.max(1, Number(body.triggerMinQty ?? 1));
    const targetPromoQty = Math.max(
      triggerMinQty,
      Number(body.targetPromoQty ?? triggerMinQty)
    );
    const discountPct = Math.min(80, Math.max(1, Number(body.discountPct ?? 5)));

    const { error: insErr } = await supabase
      .from("supplier_promotions")
      .insert({
        supplier_id: supplierId,
        sku_id: skuId,
        promo_type: promoType,
        trigger_min_qty: triggerMinQty,
        target_promo_qty: targetPromoQty,
        discount_pct: discountPct,
        platform_commission_pct: Math.max(
          0,
          Number(body.platformCommissionPct ?? 2.5)
        ),
        budget_remaining_aed: Math.max(
          0,
          Number(body.budgetRemainingAed ?? 5000)
        ),
        pitch_hint_en:
          String(body.pitchHintEn ?? "").trim() ||
          `${promoType === PROMO_TYPES.NEW_BRAND_BONUS ? "New Launch" : "Volume Tier"}: ${discountPct}% off at ${targetPromoQty} units`,
        active: body.active !== false,
        expires_at: body.expiresAt || null,
      });

    if (insErr) throw insErr;

    const storeId = await resolveAdminStoreId(auth.session, body.storeId);
    await recordPromotionVersion(supabase, {
      storeId,
      supplierId,
      source: body.source ?? "manual",
      changeSummary:
        body.changeSummary ||
        `Created ${promoType} offer (${discountPct}% off at ${targetPromoQty} qty)`,
      createdBy: auth.session.email,
    });

    const offers = await listAdminOffers();
    return NextResponse.json({ offers }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to create offer.",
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
      promoType?: string;
      triggerMinQty?: number;
      targetPromoQty?: number;
      discountPct?: number;
      budgetRemainingAed?: number;
      pitchHintEn?: string;
      active?: boolean;
      expiresAt?: string | null;
    };

    const id = String(body.id ?? "").trim();
    if (!id) {
      return NextResponse.json(
        { error: "Offer id is required." },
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

    const patch: Record<string, unknown> = {};
    if (body.promoType) {
      patch.promo_type =
        body.promoType === PROMO_TYPES.NEW_BRAND_BONUS
          ? PROMO_TYPES.NEW_BRAND_BONUS
          : PROMO_TYPES.VOLUME_TIER;
    }
    if (body.triggerMinQty !== undefined) {
      patch.trigger_min_qty = Math.max(1, Number(body.triggerMinQty));
    }
    if (body.targetPromoQty !== undefined) {
      patch.target_promo_qty = Math.max(1, Number(body.targetPromoQty));
    }
    if (body.discountPct !== undefined) {
      patch.discount_pct = Math.min(80, Math.max(1, Number(body.discountPct)));
    }
    if (body.budgetRemainingAed !== undefined) {
      patch.budget_remaining_aed = Math.max(0, Number(body.budgetRemainingAed));
    }
    if (body.pitchHintEn !== undefined) {
      patch.pitch_hint_en = String(body.pitchHintEn).trim();
    }
    if (body.active !== undefined) {
      patch.active = Boolean(body.active);
    }
    if (body.expiresAt !== undefined) {
      patch.expires_at = body.expiresAt || null;
    }

    const { error: updErr } = await supabase
      .from("supplier_promotions")
      .update(patch)
      .eq("id", id);

    if (updErr) throw updErr;

    const storeId = await resolveAdminStoreId(auth.session, body.storeId);
    await recordPromotionVersion(supabase, {
      storeId,
      source: "manual",
      changeSummary:
        body.active !== undefined && Object.keys(patch).length === 1
          ? `${body.active ? "Activated" : "Paused"} offer ${id.slice(0, 8)}`
          : `Updated offer ${id.slice(0, 8)}`,
      createdBy: auth.session.email,
    });

    const offers = await listAdminOffers();
    return NextResponse.json({ offers });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to update offer.",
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
        { error: "Offer id is required." },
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
      .from("supplier_promotions")
      .delete()
      .eq("id", id);

    if (error) throw error;

    const storeId = await resolveAdminStoreId(auth.session, requestedStoreId);
    await recordPromotionVersion(supabase, {
      storeId,
      source: "manual",
      changeSummary: `Deleted offer ${id.slice(0, 8)}`,
      createdBy: auth.session.email,
    });

    const offers = await listAdminOffers();
    return NextResponse.json({ offers });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to delete offer.",
      },
      { status: 500 }
    );
  }
}
