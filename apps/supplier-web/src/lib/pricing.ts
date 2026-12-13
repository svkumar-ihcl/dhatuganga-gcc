export const CURRENCY_CODE = "AED" as const;
export const UAE_VAT_RATE = 0.05;

export interface TierPricingBreakdown {
  qty: number;
  unitPriceAed: number;
  grossSubtotalAed: number;
  discountPct: number;
  discountAed: number;
  netSubtotalAed: number;
  vatAed: number;
  totalAed: number;
  effectiveUnitPriceAed: number;
}

export interface TierPromotionComparison {
  baselineTriggerOrder: TierPricingBreakdown;
  promoTierOrder: TierPricingBreakdown;
  extraUnitsAdded: number;
  incrementalNetSpendAed: number;
  incrementalTotalWithVatAed: number;
  supplierDiscountFundedAed: number;
}

/** Convert AED to integer fils (1 AED = 100 fils) to prevent floating-point drift. */
export function aedToFils(aed: number): number {
  return Math.round(aed * 100);
}

/** Convert integer fils back to AED rounded to 2 decimal places. */
export function filsToAed(fils: number): number {
  return Math.round(fils) / 100;
}

export function formatAed(amountAed: number): string {
  return `AED ${amountAed.toFixed(2)}`;
}

/**
 * Deterministic backend calculation for a single line item with 5% UAE VAT
 * applied strictly to the post-discount net subtotal.
 */
export function calculateLinePricing(
  qty: number,
  unitPriceAed: number,
  discountPct: number
): TierPricingBreakdown {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("Quantity must be a positive number.");
  }
  if (!Number.isFinite(unitPriceAed) || unitPriceAed <= 0) {
    throw new Error("Unit price must be positive in AED.");
  }
  if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 80) {
    throw new Error("Discount percentage must be between 0 and 80.");
  }

  const unitFils = aedToFils(unitPriceAed);
  const grossFils = unitFils * qty;
  const discountFils = Math.round((grossFils * discountPct) / 100);
  const netFils = grossFils - discountFils;
  const vatFils = Math.round(netFils * UAE_VAT_RATE);
  const totalFils = netFils + vatFils;
  const effectiveUnitFils = Math.round(netFils / qty);

  return {
    qty,
    unitPriceAed: filsToAed(unitFils),
    grossSubtotalAed: filsToAed(grossFils),
    discountPct,
    discountAed: filsToAed(discountFils),
    netSubtotalAed: filsToAed(netFils),
    vatAed: filsToAed(vatFils),
    totalAed: filsToAed(totalFils),
    effectiveUnitPriceAed: filsToAed(effectiveUnitFils),
  };
}

/**
 * Compares buying the baqala's baseline trigger quantity (0% tier discount)
 * versus stepping up to the supplier-funded promo quantity.
 */
export function calculateTierPromotionImpact(params: {
  unitPriceAed: number;
  triggerQty: number;
  promoQty: number;
  discountPct: number;
}): TierPromotionComparison {
  const { unitPriceAed, triggerQty, promoQty, discountPct } = params;

  if (promoQty <= triggerQty) {
    throw new Error("Promo quantity must be strictly greater than trigger quantity.");
  }

  const baselineTriggerOrder = calculateLinePricing(triggerQty, unitPriceAed, 0);
  const promoTierOrder = calculateLinePricing(promoQty, unitPriceAed, discountPct);

  const incrementalNetFils =
    aedToFils(promoTierOrder.netSubtotalAed) - aedToFils(baselineTriggerOrder.netSubtotalAed);
  const incrementalTotalFils =
    aedToFils(promoTierOrder.totalAed) - aedToFils(baselineTriggerOrder.totalAed);

  return {
    baselineTriggerOrder,
    promoTierOrder,
    extraUnitsAdded: promoQty - triggerQty,
    incrementalNetSpendAed: filsToAed(incrementalNetFils),
    incrementalTotalWithVatAed: filsToAed(incrementalTotalFils),
    supplierDiscountFundedAed: promoTierOrder.discountAed,
  };
}

export interface CartLineInput {
  skuId: string;
  skuName: string;
  unitLabel: string;
  qty: number;
  unitPriceAed: number;
  discountPct: number;
  promotionId?: string | null;
  platformCommissionPct?: number;
}

export interface ComputedCartLine {
  skuId: string;
  skuName: string;
  unitLabel: string;
  qty: number;
  unitPriceAed: number;
  discountPct: number;
  grossLineAed: number;
  discountAed: number;
  netLineAed: number;
  promotionId: string | null;
  platformCommissionAed: number;
}

export interface CartTotalsSummary {
  currency: "AED";
  vatRate: 0.05;
  lines: ComputedCartLine[];
  grossSubtotalAed: number;
  discountAed: number;
  netSubtotalAed: number;
  vatAed: number;
  totalAed: number;
  platformCommissionAed: number;
}

/**
 * Deterministic multi-line cart pricing in integer fils with 5% UAE VAT
 * applied to the post-discount net subtotal.
 */
export function calculateCartTotals(
  inputs: CartLineInput[]
): CartTotalsSummary {
  let grossTotalFils = 0;
  let discountTotalFils = 0;
  let commissionTotalFils = 0;

  const lines: ComputedCartLine[] = inputs.map((item) => {
    const line = calculateLinePricing(
      item.qty,
      item.unitPriceAed,
      item.discountPct
    );
    const lineGrossFils = aedToFils(line.grossSubtotalAed);
    const lineDiscountFils = aedToFils(line.discountAed);
    const lineNetFils = aedToFils(line.netSubtotalAed);
    const commissionPct = item.promotionId
      ? item.platformCommissionPct ?? 2.5
      : 0;
    const lineCommissionFils = Math.round((lineNetFils * commissionPct) / 100);

    grossTotalFils += lineGrossFils;
    discountTotalFils += lineDiscountFils;
    commissionTotalFils += lineCommissionFils;

    return {
      skuId: item.skuId,
      skuName: item.skuName,
      unitLabel: item.unitLabel,
      qty: line.qty,
      unitPriceAed: line.unitPriceAed,
      discountPct: line.discountPct,
      grossLineAed: line.grossSubtotalAed,
      discountAed: line.discountAed,
      netLineAed: line.netSubtotalAed,
      promotionId: item.promotionId ?? null,
      platformCommissionAed: filsToAed(lineCommissionFils),
    };
  });

  const netSubtotalFils = grossTotalFils - discountTotalFils;
  const vatFils = Math.round(netSubtotalFils * UAE_VAT_RATE);
  const totalFils = netSubtotalFils + vatFils;

  return {
    currency: CURRENCY_CODE,
    vatRate: UAE_VAT_RATE,
    lines,
    grossSubtotalAed: filsToAed(grossTotalFils),
    discountAed: filsToAed(discountTotalFils),
    netSubtotalAed: filsToAed(netSubtotalFils),
    vatAed: filsToAed(vatFils),
    totalAed: filsToAed(totalFils),
    platformCommissionAed: filsToAed(commissionTotalFils),
  };
}
