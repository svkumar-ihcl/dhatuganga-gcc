import {
  allocateStoreOrderNumber,
  createStoreWishlistEntry,
  getLowStockForStore,
  getSkuByCode,
  getStoreProfile,
  listActivePromotions,
} from "../data/inventoryRepository.js";
import { calculateSupplierVolumeUpsellPricing } from "../pricing/calculator.js";
import {
  ADD_TO_WISHLIST_TOOL_NAME,
  CALCULATE_VOLUME_UPSELL_TOOL_NAME,
  CHECK_LOW_STOCK_TOOL_NAME,
  CONFIRM_REPLENISHMENT_ORDER_TOOL_NAME,
} from "./definitions.js";

export interface CheckLowStockArgs {
  storeId: string;
}

export interface CalculateVolumeUpsellArgs {
  skuCode: string;
  requestedQty: number;
}

export async function handleCheckLowStock(args: CheckLowStockArgs) {
  const store = await getStoreProfile(args.storeId);
  if (!store) {
    return {
      ok: false,
      error: `Store '${args.storeId}' not found.`,
    };
  }

  const lowStockItems = await getLowStockForStore(args.storeId);
  const activePromotions = await listActivePromotions();

  const itemsWithPromos = lowStockItems.map((item) => {
    const promo = activePromotions.find(
      (p) => p.targetSkuCode === item.skuCode
    );
    return {
      skuCode: item.skuCode,
      name: item.name,
      brand: item.brand,
      unitLabel: item.unitLabel,
      unitPriceAed: item.unitPriceAed,
      currentQty: item.currentQty,
      reorderThreshold: item.reorderThreshold,
      recommendedOrderQty: item.recommendedOrderQty,
      hasActiveVolumePromo: Boolean(promo),
      activeVolumePromo: promo
        ? {
            promotionId: promo.id,
            triggerQty: promo.triggerQty,
            promoQty: promo.promoQty,
            discountPct: promo.discountPct,
            promoHeadline: promo.promoHeadline,
          }
        : null,
    };
  });

  return {
    ok: true,
    currency: "AED",
    vatRate: 0.05,
    store: {
      storeId: store.storeId,
      storeName: store.storeName,
      emirate: store.emirate,
      preferredLanguage: store.preferredLanguage,
    },
    lowStockCount: itemsWithPromos.length,
    lowStockItems: itemsWithPromos,
  };
}

export async function handleCalculateSupplierVolumeUpsell(
  args: CalculateVolumeUpsellArgs
) {
  const sku = await getSkuByCode(args.skuCode);
  if (!sku) {
    return {
      ok: false,
      error: `SKU '${args.skuCode}' not found.`,
    };
  }

  const requestedQty = Number(args.requestedQty);
  if (!Number.isInteger(requestedQty) || requestedQty <= 0) {
    return {
      ok: false,
      error: "requestedQty must be a positive whole number.",
    };
  }

  const activePromotions = await listActivePromotions(sku.skuCode);
  const calculation = calculateSupplierVolumeUpsellPricing({
    skuCode: sku.skuCode,
    skuName: sku.name,
    unitLabel: sku.unitLabel,
    unitPriceAed: sku.unitPriceAed,
    requestedQty,
    activePromotions,
  });

  return {
    ok: true,
    ...calculation,
  };
}

export async function dispatchToolCall(
  name: string,
  rawArgs: Record<string, unknown> | undefined
): Promise<Record<string, unknown>> {
  const args = rawArgs ?? {};

  switch (name) {
    case CHECK_LOW_STOCK_TOOL_NAME:
      return handleCheckLowStock({
        storeId: String(args.storeId ?? ""),
      });

    case CALCULATE_VOLUME_UPSELL_TOOL_NAME:
      return handleCalculateSupplierVolumeUpsell({
        skuCode: String(args.skuCode ?? ""),
        requestedQty: Number(args.requestedQty),
      });

    case CONFIRM_REPLENISHMENT_ORDER_TOOL_NAME: {
      const storeId = String(args.storeId ?? "");
      const skuCode = String(args.skuCode ?? "");
      const qty = Math.round(Number(args.qty ?? 0));
      const sku = await getSkuByCode(skuCode);
      if (!sku || qty <= 0) {
        return { ok: false, error: "Invalid storeId, skuCode, or qty." };
      }
      const promos = await listActivePromotions(sku.skuCode);
      const pricing = calculateSupplierVolumeUpsellPricing({
        skuCode: sku.skuCode,
        skuName: sku.name,
        unitLabel: sku.unitLabel,
        unitPriceAed: sku.unitPriceAed,
        requestedQty: qty,
        activePromotions: promos,
      });
      const orderNumber = await allocateStoreOrderNumber(storeId);
      return {
        ok: true,
        orderNumber,
        spokenOrderReference: `Order number ${orderNumber}`,
        currency: "AED",
        totalAed: pricing.requestedOrder.totalAed,
        vatAed: pricing.requestedOrder.vatAed,
      };
    }

    case ADD_TO_WISHLIST_TOOL_NAME: {
      const ch = String(args.notifyChannel ?? "both").toLowerCase();
      const notifyChannel =
        ch === "call" || ch === "whatsapp" ? ch : "both";
      const created = await createStoreWishlistEntry({
        storeId: String(args.storeId ?? ""),
        itemName: String(args.itemName ?? ""),
        requestedQty: Number(args.requestedQty ?? 1),
        unit: String(args.unit ?? "units"),
        skuId: args.skuId ? String(args.skuId) : null,
        supplierId: args.supplierId ? String(args.supplierId) : null,
        notifyChannel,
      });
      return { ok: true, wishlistItem: created };
    }

    default:
      return {
        ok: false,
        error: `Unsupported tool '${name}'.`,
      };
  }
}
