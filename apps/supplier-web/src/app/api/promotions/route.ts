import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { findSkuByCode } from "@/lib/catalog";
import { calculateTierPromotionImpact } from "@/lib/pricing";
import {
  createVolumePromotion,
  listSkus,
  listVolumePromotions,
} from "@/lib/promotionsStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { promotions, skus, storageMode, storageError } =
    await listVolumePromotions();
  return NextResponse.json({
    currency: "AED",
    vatRate: 0.05,
    storageMode,
    storageError: storageError ?? null,
    skus,
    promotions,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["supplier", "superadmin"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;

    const supplierName = String(body.supplierName ?? "").trim();
    const targetSkuCode = String(body.targetSkuCode ?? "").trim();
    const triggerQty = Number(body.triggerQty);
    const promoQty = Number(body.promoQty);
    const discountPct = Number(body.discountPct);
    const promoHeadline =
      typeof body.promoHeadline === "string" ? body.promoHeadline : undefined;

    if (!supplierName) {
      return NextResponse.json(
        { error: "Supplier / distributor name is required." },
        { status: 400 }
      );
    }

    const { skus } = await listSkus();
    const sku =
      skus.find(
        (s) =>
          s.skuCode === targetSkuCode ||
          s.id === targetSkuCode ||
          s.barcode === targetSkuCode
      ) ?? findSkuByCode(targetSkuCode);

    if (!sku) {
      return NextResponse.json(
        { error: "Selected Target SKU was not found in the catalog." },
        { status: 400 }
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

    // Deterministic backend calculation verifies AED + 5% UAE VAT before saving.
    const pricingImpact = calculateTierPromotionImpact({
      unitPriceAed: sku.unitPriceAed,
      triggerQty,
      promoQty,
      discountPct,
    });

    const { promotion, storageMode } = await createVolumePromotion({
      supplierName,
      targetSkuCode,
      triggerQty,
      promoQty,
      discountPct,
      promoHeadline,
    });

    return NextResponse.json(
      { promotion, pricingImpact, storageMode },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create volume promotion.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
