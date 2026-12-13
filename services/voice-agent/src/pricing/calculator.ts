export const CURRENCY_CODE = "AED" as const;
export const UAE_VAT_RATE = 0.05;

export interface LinePricingAed {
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

export interface VolumeTierOffer {
  id: string;
  supplierName: string;
  targetSkuCode: string;
  triggerQty: number;
  promoQty: number;
  discountPct: number;
  promoHeadline: string;
  isActive: boolean;
}

export interface VolumeUpsellCalculation {
  currency: "AED";
  vatRate: 0.05;
  skuCode: string;
  skuName: string;
  unitLabel: string;
  requestedOrder: LinePricingAed;
  upsellAvailable: boolean;
  upsellReason: string;
  upsellOption: {
    promotionId: string;
    supplierName: string;
    promoHeadline: string;
    promoOrder: LinePricingAed;
    extraUnitsAdded: number;
    incrementalNetSpendAed: number;
    incrementalTotalWithVatAed: number;
    supplierDiscountFundedAed: number;
    effectiveUnitSavingsAed: number;
  } | null;
}

export function aedToFils(aed: number): number {
  return Math.round(aed * 100);
}

export function filsToAed(fils: number): number {
  return Math.round(fils) / 100;
}

/**
 * Deterministic backend calculation for AED pricing + 5% UAE VAT.
 * Zero LLM math: every number is computed in integer fils.
 */
export function calculateLinePricingAed(
  qty: number,
  unitPriceAed: number,
  discountPct: number
): LinePricingAed {
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new Error("Quantity must be a positive integer.");
  }
  if (!Number.isFinite(unitPriceAed) || unitPriceAed <= 0) {
    throw new Error("Unit price must be a positive AED amount.");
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
 * Computes the baqala's requested order total and checks whether a
 * supplier-funded volume tier upsell applies (e.g., 80 -> 100 kg sugar).
 */
export function calculateSupplierVolumeUpsellPricing(params: {
  skuCode: string;
  skuName: string;
  unitLabel: string;
  unitPriceAed: number;
  requestedQty: number;
  activePromotions: VolumeTierOffer[];
}): VolumeUpsellCalculation {
  const {
    skuCode,
    skuName,
    unitLabel,
    unitPriceAed,
    requestedQty,
    activePromotions,
  } = params;

  const matchingPromos = activePromotions
    .filter((p) => p.isActive && p.targetSkuCode === skuCode)
    .sort((a, b) => a.promoQty - b.promoQty);

  // If the requested quantity already meets or exceeds a promo tier, apply its discount directly.
  const alreadyQualified = [...matchingPromos]
    .reverse()
    .find((p) => requestedQty >= p.promoQty);

  const requestedOrder = calculateLinePricingAed(
    requestedQty,
    unitPriceAed,
    alreadyQualified ? alreadyQualified.discountPct : 0
  );

  // Find the next higher volume tier whose triggerQty has been met (or closest active tier above requestedQty).
  const stepUpPromo =
    matchingPromos.find(
      (p) => requestedQty >= p.triggerQty && requestedQty < p.promoQty
    ) ??
    matchingPromos.find((p) => requestedQty < p.promoQty);

  if (!stepUpPromo) {
    return {
      currency: CURRENCY_CODE,
      vatRate: UAE_VAT_RATE,
      skuCode,
      skuName,
      unitLabel,
      requestedOrder,
      upsellAvailable: false,
      upsellReason: alreadyQualified
        ? `Requested quantity (${requestedQty} ${unitLabel}) already qualifies for the ${alreadyQualified.discountPct}% volume tier discount.`
        : `No active supplier volume tier promotion found above ${requestedQty} ${unitLabel} for ${skuCode}.`,
      upsellOption: null,
    };
  }

  const promoOrder = calculateLinePricingAed(
    stepUpPromo.promoQty,
    unitPriceAed,
    stepUpPromo.discountPct
  );

  const incrementalNetFils =
    aedToFils(promoOrder.netSubtotalAed) -
    aedToFils(requestedOrder.netSubtotalAed);
  const incrementalTotalFils =
    aedToFils(promoOrder.totalAed) - aedToFils(requestedOrder.totalAed);
  const unitSavingsFils =
    aedToFils(requestedOrder.effectiveUnitPriceAed) -
    aedToFils(promoOrder.effectiveUnitPriceAed);

  const triggerMet = requestedQty >= stepUpPromo.triggerQty;

  return {
    currency: CURRENCY_CODE,
    vatRate: UAE_VAT_RATE,
    skuCode,
    skuName,
    unitLabel,
    requestedOrder,
    upsellAvailable: true,
    upsellReason: triggerMet
      ? `Trigger qty (${stepUpPromo.triggerQty} ${unitLabel}) reached: stepping up to ${stepUpPromo.promoQty} ${unitLabel} unlocks ${stepUpPromo.discountPct}% off funded by ${stepUpPromo.supplierName}.`
      : `Active promo available: increasing order from ${requestedQty} to ${stepUpPromo.promoQty} ${unitLabel} unlocks ${stepUpPromo.discountPct}% off funded by ${stepUpPromo.supplierName}.`,
    upsellOption: {
      promotionId: stepUpPromo.id,
      supplierName: stepUpPromo.supplierName,
      promoHeadline: stepUpPromo.promoHeadline,
      promoOrder,
      extraUnitsAdded: stepUpPromo.promoQty - requestedQty,
      incrementalNetSpendAed: filsToAed(incrementalNetFils),
      incrementalTotalWithVatAed: filsToAed(incrementalTotalFils),
      supplierDiscountFundedAed: promoOrder.discountAed,
      effectiveUnitSavingsAed: filsToAed(unitSavingsFils),
    },
  };
}
