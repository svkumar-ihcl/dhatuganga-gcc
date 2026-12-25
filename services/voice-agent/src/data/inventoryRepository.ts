import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "../config/env.js";
import type { TdraStoreConsent } from "../config/tdraGuard.js";
import type { VolumeTierOffer } from "../pricing/calculator.js";

export interface StoreProfile extends TdraStoreConsent {
  emirate: "Dubai" | "Abu Dhabi" | "Sharjah";
  phoneE164: string;
  preferredLanguage: "en" | "ar" | "hi" | "ur";
}

export interface SkuCatalogItem {
  skuCode: string;
  name: string;
  brand: string;
  unitLabel: string;
  unitPriceAed: number;
}

export interface StoreInventoryItem {
  storeId: string;
  skuCode: string;
  currentQty: number;
  reorderThreshold: number;
  recommendedOrderQty: number;
}

const SEED_STORES: StoreProfile[] = [
  {
    storeId: "store-dubai-deira-01",
    storeName: "Al Noor Baqala - Deira",
    emirate: "Dubai",
    phoneE164: "+971501234567",
    tdraOptIn: true,
    preferredLanguage: "en",
  },
  {
    storeId: "store-abudhabi-khalidiya-02",
    storeName: "Al Madina Grocery - Khalidiya",
    emirate: "Abu Dhabi",
    phoneE164: "+971509876543",
    tdraOptIn: true,
    preferredLanguage: "ar",
  },
  {
    storeId: "store-dubai-no-optin-03",
    storeName: "Jumeirah Mini Mart",
    emirate: "Dubai",
    phoneE164: "+971505550000",
    tdraOptIn: false,
    preferredLanguage: "en",
  },
];

const SEED_SKUS: SkuCatalogItem[] = [
  {
    skuCode: "SUGAR-1KG",
    name: "Fine White Sugar 1kg",
    brand: "Al Khaleej",
    unitLabel: "kg",
    unitPriceAed: 4.5,
  },
  {
    skuCode: "RICE-5KG",
    name: "Indian Basmati Rice 5kg",
    brand: "Gulf Harvest",
    unitLabel: "bag",
    unitPriceAed: 34.0,
  },
  {
    skuCode: "OIL-1.5L",
    name: "Pure Sunflower Oil 1.5L",
    brand: "Noor",
    unitLabel: "bottle",
    unitPriceAed: 16.5,
  },
  {
    skuCode: "TEA-400G",
    name: "Loose Black Tea 400g",
    brand: "Karak Gold",
    unitLabel: "box",
    unitPriceAed: 13.0,
  },
];

const SEED_INVENTORY: StoreInventoryItem[] = [
  {
    storeId: "store-dubai-deira-01",
    skuCode: "SUGAR-1KG",
    currentQty: 14,
    reorderThreshold: 25,
    recommendedOrderQty: 80,
  },
  {
    storeId: "store-dubai-deira-01",
    skuCode: "OIL-1.5L",
    currentQty: 6,
    reorderThreshold: 12,
    recommendedOrderQty: 30,
  },
  {
    storeId: "store-dubai-deira-01",
    skuCode: "RICE-5KG",
    currentQty: 28,
    reorderThreshold: 15,
    recommendedOrderQty: 20,
  },
  {
    storeId: "store-abudhabi-khalidiya-02",
    skuCode: "SUGAR-1KG",
    currentQty: 10,
    reorderThreshold: 20,
    recommendedOrderQty: 80,
  },
  {
    storeId: "store-abudhabi-khalidiya-02",
    skuCode: "TEA-400G",
    currentQty: 5,
    reorderThreshold: 15,
    recommendedOrderQty: 24,
  },
];

const SEED_PROMOTIONS: VolumeTierOffer[] = [
  {
    id: "promo-sugar-100",
    supplierName: "Al Khaleej Foods Distribution LLC",
    targetSkuCode: "SUGAR-1KG",
    triggerQty: 80,
    promoQty: 100,
    discountPct: 8,
    promoHeadline: "Step up 80 -> 100 kg Sugar for 8% supplier-funded rebate",
    isActive: true,
  },
  {
    id: "promo-oil-50",
    supplierName: "Emirates Edible Oils Co.",
    targetSkuCode: "OIL-1.5L",
    triggerQty: 30,
    promoQty: 50,
    discountPct: 10,
    promoHeadline: "Upgrade 30 -> 50 bottles Sunflower Oil to unlock 10% off",
    isActive: true,
  },
];

function getSupabaseClient(): SupabaseClient | null {
  const env = loadEnv();
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    return null;
  }
  return createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getStoreProfile(
  storeId: string
): Promise<StoreProfile | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("stores")
      .select("id, name, emirate, phone_e164, tdra_opt_in, preferred_locale")
      .eq("id", storeId)
      .maybeSingle();

    if (!error && data) {
      return {
        storeId: String(data.id),
        storeName: String(data.name),
        emirate: (data.emirate as StoreProfile["emirate"]) ?? "Dubai",
        phoneE164: String(data.phone_e164 ?? ""),
        tdraOptIn: Boolean(data.tdra_opt_in),
        preferredLanguage:
          (data.preferred_locale as StoreProfile["preferredLanguage"]) ?? "en",
      };
    }
  }

  return SEED_STORES.find((s) => s.storeId === storeId) ?? null;
}

export async function getSkuByCode(
  skuCode: string
): Promise<SkuCatalogItem | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("skus")
      .select("sku_code, name, brand, unit_label, unit_price_aed")
      .eq("sku_code", skuCode)
      .maybeSingle();

    if (!error && data) {
      return {
        skuCode: String(data.sku_code),
        name: String(data.name),
        brand: String(data.brand),
        unitLabel: String(data.unit_label),
        unitPriceAed: Number(data.unit_price_aed),
      };
    }
  }

  return SEED_SKUS.find((sku) => sku.skuCode === skuCode) ?? null;
}

export async function getLowStockForStore(
  storeId: string
): Promise<Array<StoreInventoryItem & SkuCatalogItem>> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("store_inventory")
      .select(
        "store_id, sku_code, current_qty, reorder_threshold, recommended_order_qty"
      )
      .eq("store_id", storeId);

    if (!error && data && data.length > 0) {
      const results: Array<StoreInventoryItem & SkuCatalogItem> = [];
      for (const row of data) {
        if (Number(row.current_qty) <= Number(row.reorder_threshold)) {
          const sku = await getSkuByCode(String(row.sku_code));
          if (sku) {
            results.push({
              ...sku,
              storeId: String(row.store_id),
              currentQty: Number(row.current_qty),
              reorderThreshold: Number(row.reorder_threshold),
              recommendedOrderQty: Number(row.recommended_order_qty),
            });
          }
        }
      }
      return results;
    }
  }

  return SEED_INVENTORY.filter(
    (item) =>
      item.storeId === storeId && item.currentQty <= item.reorderThreshold
  )
    .map((item) => {
      const sku = SEED_SKUS.find((s) => s.skuCode === item.skuCode);
      if (!sku) return null;
      return { ...sku, ...item };
    })
    .filter(
      (row): row is StoreInventoryItem & SkuCatalogItem => row !== null
    );
}

export async function listActivePromotions(
  skuCode?: string
): Promise<VolumeTierOffer[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    let query = supabase
      .from("supplier_promotions")
      .select("*")
      .eq("is_active", true);

    if (skuCode) {
      query = query.eq("target_sku_code", skuCode);
    }

    const { data, error } = await query;
    if (!error && data) {
      return data.map((row) => ({
        id: String(row.id),
        supplierName: String(row.supplier_name),
        targetSkuCode: String(row.target_sku_code),
        triggerQty: Number(row.trigger_qty),
        promoQty: Number(row.promo_qty),
        discountPct: Number(row.discount_pct),
        promoHeadline: String(row.promo_headline ?? ""),
        isActive: Boolean(row.is_active),
      }));
    }
  }

  return SEED_PROMOTIONS.filter(
    (p) => p.isActive && (!skuCode || p.targetSkuCode === skuCode)
  );
}

const offlineOrderCounters = new Map<string, number>();

/**
 * Allocates sequential per-store order numbers (1001+) via Supabase RPC
 * `allocate_store_order_number(p_store_id)` with offline fallback.
 */
export async function allocateStoreOrderNumber(storeId: string): Promise<number> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.rpc("allocate_store_order_number", {
      p_store_id: storeId,
    });
    if (!error && data != null) {
      return Number(data);
    }
  }

  const next = offlineOrderCounters.get(storeId) ?? 1001;
  offlineOrderCounters.set(storeId, next + 1);
  return next;
}

export async function createStoreWishlistEntry(params: {
  storeId: string;
  itemName: string;
  requestedQty: number;
  unit: string;
  skuId?: string | null;
  supplierId?: string | null;
  notifyChannel: "call" | "whatsapp" | "both";
}) {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from("store_wishlist")
      .insert({
        store_id: params.storeId,
        sku_id: params.skuId ?? null,
        supplier_id: params.supplierId ?? null,
        requested_item_name: params.itemName,
        requested_qty: params.requestedQty,
        unit: params.unit,
        notify_channel: params.notifyChannel,
        status: "open",
      })
      .select("id, requested_item_name, requested_qty, unit, notify_channel, status")
      .maybeSingle();

    if (!error && data) {
      return data;
    }
  }

  return {
    id: `wishlist-${Date.now()}`,
    requested_item_name: params.itemName,
    requested_qty: params.requestedQty,
    unit: params.unit,
    notify_channel: params.notifyChannel,
    status: "open",
  };
}
