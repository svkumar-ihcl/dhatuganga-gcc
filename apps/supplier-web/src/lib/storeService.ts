import type { SupabaseClient } from "@supabase/supabase-js";
import { PROMO_TYPES, PromoType, SEED_SKUS } from "./catalog";
import { CartTotalsSummary, calculateCartTotals } from "./pricing";
import { ensureSupabaseSeeded } from "./promotionsStore";
import { getSupabaseAdminClient } from "./supabaseAdmin";
import { TdraEvaluation, evaluateTdraCompliance } from "./tdra";

export type SupportedVoiceLanguage = "en" | "ar" | "hi" | "ml";

export interface StoreRecord {
  id: string;
  name: string;
  ownerName: string;
  emirate: string;
  area: string;
  phoneE164: string;
  preferredLanguage: SupportedVoiceLanguage;
  voiceOptIn: boolean;
  preferredCallStart: string;
  preferredCallEnd: string;
}

export interface CatalogSkuView {
  skuId: string;
  skuCode: string;
  barcode: string;
  nameEn: string;
  nameAr: string;
  brand: string;
  category: string;
  unitLabel: string;
  unitPriceAed: number;
  isNewLaunch: boolean;
  warehouseStockQty: number;
}

export interface StoreInventoryView {
  id: string;
  storeId: string;
  skuId: string;
  skuCode: string;
  barcode: string;
  nameEn: string;
  nameAr: string;
  brand: string;
  category: string;
  unitLabel: string;
  unitPriceAed: number;
  isNewLaunch: boolean;
  warehouseStockQty: number;
  currentStockQty: number;
  avgDailySalesQty: number;
  daysRemaining: number;
  isLowStock: boolean;
  recommendedOrderQty: number;
  lastOrderedQty: number | null;
  lastOrderedAt: string | null;
}

export interface StorePromotionView {
  id: string;
  supplierId: string;
  supplierName: string;
  skuId: string;
  skuCode: string;
  skuName: string;
  brand: string;
  unitLabel: string;
  unitPriceAed: number;
  promoType: PromoType;
  triggerMinQty: number;
  targetPromoQty: number;
  discountPct: number;
  platformCommissionPct: number;
  budgetRemainingAed: number;
  pitchHintEn: string;
  active: boolean;
}

export interface OrderItemView {
  id: string;
  skuId: string;
  skuName: string;
  unitLabel: string;
  promotionId: string | null;
  qty: number;
  unitPriceAed: number;
  discountAed: number;
  lineTotalAed: number;
}

export interface StoreOrderView {
  id: string;
  storeOrderNumber: number;
  storeId: string;
  sourceChannel: string;
  status: string;
  fulfillmentStatus: string;
  customerName: string | null;
  customerPhone: string | null;
  subtotalAed: number;
  discountAed: number;
  vatAed: number;
  totalAed: number;
  platformCommissionAed: number;
  createdAt: string;
  items: OrderItemView[];
}

export interface StoreDashboardData {
  storageMode: "supabase" | "memory";
  storageError?: string;
  stores: StoreRecord[];
  selectedStore: StoreRecord;
  inventory: StoreInventoryView[];
  catalogSkus: CatalogSkuView[];
  promotions: StorePromotionView[];
  recentOrders: StoreOrderView[];
  tdraStatus: TdraEvaluation;
}

const SEED_STORES = [
  {
    id: "22222222-2222-4222-8222-222222220001",
    name: "Al Madina Mini Mart - Deira",
    owner_name: "Salim Al Hashimi",
    emirate: "Dubai",
    area: "Deira",
    phone_e164: "+971501234501",
    preferred_language: "hi",
    voice_opt_in: true,
    preferred_call_start: "09:00:00",
    preferred_call_end: "18:00:00",
  },
  {
    id: "22222222-2222-4222-8222-222222220002",
    name: "Al Noor Baqala - Al Karama",
    owner_name: "Tariq Mahmood",
    emirate: "Dubai",
    area: "Al Karama",
    phone_e164: "+971501234502",
    preferred_language: "ar",
    voice_opt_in: true,
    preferred_call_start: "09:00:00",
    preferred_call_end: "18:00:00",
  },
  {
    id: "22222222-2222-4222-8222-222222220003",
    name: "Khalidiya Fresh Grocery",
    owner_name: "Anoop Menon",
    emirate: "Abu Dhabi",
    area: "Al Khalidiya",
    phone_e164: "+971501234503",
    preferred_language: "ml",
    voice_opt_in: false,
    preferred_call_start: "10:00:00",
    preferred_call_end: "17:00:00",
  },
];

interface InventoryTemplate {
  barcode: string;
  currentStockQty: number;
  avgDailySalesQty: number;
}

const INVENTORY_BY_STORE_INDEX: Record<number, InventoryTemplate[]> = {
  0: [
    // Al Madina Mini Mart - Deira (Sugar 1.8d, Oil 2.25d, Tea 2.4d -> < 4 days!)
    { barcode: "6291000100012", currentStockQty: 18, avgDailySalesQty: 10 },
    { barcode: "6291000100029", currentStockQty: 9, avgDailySalesQty: 4 },
    { barcode: "6291000100043", currentStockQty: 6, avgDailySalesQty: 2.5 },
    { barcode: "6291000100036", currentStockQty: 28, avgDailySalesQty: 4 },
    { barcode: "6291000100050", currentStockQty: 35, avgDailySalesQty: 6 },
    { barcode: "6291000100067", currentStockQty: 0, avgDailySalesQty: 0 },
  ],
  1: [
    { barcode: "6291000100012", currentStockQty: 22, avgDailySalesQty: 8 },
    { barcode: "6291000100029", currentStockQty: 7, avgDailySalesQty: 3 },
    { barcode: "6291000100043", currentStockQty: 18, avgDailySalesQty: 2 },
    { barcode: "6291000100036", currentStockQty: 10, avgDailySalesQty: 3.5 },
    { barcode: "6291000100050", currentStockQty: 12, avgDailySalesQty: 5 },
    { barcode: "6291000100067", currentStockQty: 0, avgDailySalesQty: 0 },
  ],
  2: [
    { barcode: "6291000100012", currentStockQty: 15, avgDailySalesQty: 6 },
    { barcode: "6291000100029", currentStockQty: 20, avgDailySalesQty: 3 },
    { barcode: "6291000100043", currentStockQty: 5, avgDailySalesQty: 2 },
    { barcode: "6291000100036", currentStockQty: 14, avgDailySalesQty: 4 },
    { barcode: "6291000100050", currentStockQty: 40, avgDailySalesQty: 5 },
    { barcode: "6291000100067", currentStockQty: 0, avgDailySalesQty: 0 },
  ],
};

function makeInventorySeedUuid(storeIndex: number, skuIndex: number): string {
  const s = String(storeIndex + 1).padStart(2, "0");
  const k = String(skuIndex + 1).padStart(2, "0");
  return `33333333-3333-4333-8333-33333333${s}${k}`;
}

async function ensureStoreDataSeeded(supabase: SupabaseClient): Promise<void> {
  await ensureSupabaseSeeded(supabase);

  // 1. Upsert stores idempotently
  const { error: storeUpsertErr } = await supabase
    .from("stores")
    .upsert(SEED_STORES, { onConflict: "id", ignoreDuplicates: true });
  if (storeUpsertErr) throw storeUpsertErr;

  // 2. Load live skus to map barcode -> sku.id
  const { data: skuRows, error: skuErr } = await supabase
    .from("skus")
    .select("id, barcode, name_en");
  if (skuErr) throw skuErr;

  const skuIdByBarcode = new Map(
    (skuRows ?? [])
      .filter((r) => Boolean(r.barcode))
      .map((r) => [String(r.barcode), String(r.id)])
  );

  // 3. Check existing inventory per store so we only upsert missing rows
  const { data: existingInv, error: invErr } = await supabase
    .from("store_inventory")
    .select("store_id, sku_id");
  if (invErr) throw invErr;

  const existingPairSet = new Set(
    (existingInv ?? []).map((row) => `${row.store_id}::${row.sku_id}`)
  );

  const inventoryUpserts: Array<Record<string, unknown>> = [];
  SEED_STORES.forEach((store, storeIdx) => {
    const templates = INVENTORY_BY_STORE_INDEX[storeIdx] ?? [];
    templates.forEach((tpl, skuIdx) => {
      const skuId = skuIdByBarcode.get(tpl.barcode);
      if (!skuId) return;
      if (existingPairSet.has(`${store.id}::${skuId}`)) return;

      inventoryUpserts.push({
        id: makeInventorySeedUuid(storeIdx, skuIdx),
        store_id: store.id,
        sku_id: skuId,
        current_stock_qty: tpl.currentStockQty,
        avg_daily_sales_qty: tpl.avgDailySalesQty,
      });
    });
  });

  if (inventoryUpserts.length > 0) {
    const { error: upsertInvErr } = await supabase
      .from("store_inventory")
      .upsert(inventoryUpserts, { onConflict: "id", ignoreDuplicates: true });
    if (upsertInvErr) throw upsertInvErr;
  }
}

function mapStoreRecord(row: Record<string, unknown>): StoreRecord {
  const lang = String(row.preferred_language ?? "en");
  const normalizedLang: SupportedVoiceLanguage =
    lang === "ar" || lang === "hi" || lang === "ml" ? lang : "en";

  return {
    id: String(row.id),
    name: String(row.name),
    ownerName: String(row.owner_name ?? "Store Owner"),
    emirate: String(row.emirate ?? "Dubai"),
    area: String(row.area ?? ""),
    phoneE164: String(row.phone_e164 ?? ""),
    preferredLanguage: normalizedLang,
    voiceOptIn: Boolean(row.voice_opt_in),
    preferredCallStart: String(row.preferred_call_start ?? "09:00:00"),
    preferredCallEnd: String(row.preferred_call_end ?? "18:00:00"),
  };
}

function computeRecommendedQty(
  currentStockQty: number,
  avgDailySalesQty: number
): number {
  if (avgDailySalesQty <= 0) return 0;
  const daysRemaining = currentStockQty / avgDailySalesQty;
  if (daysRemaining >= 4) return 0;
  // Recommend ~8 days of stock cover rounded nicely (e.g. 10 kg/day -> 80 kg sugar)
  return Math.max(10, Math.ceil(avgDailySalesQty * 8));
}

function resolveSkuCodeFromRow(
  barcode: string | null | undefined,
  nameEn: string | undefined,
  skuId: string
): string {
  const match = SEED_SKUS.find(
    (s) => (barcode && s.barcode === barcode) || s.name === nameEn
  );
  return match?.skuCode ?? barcode ?? skuId;
}

export async function getStoreDashboardData(
  requestedStoreId?: string
): Promise<StoreDashboardData> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for /store."
    );
  }

  await ensureStoreDataSeeded(supabase);

  const { data: storeRows, error: storesErr } = await supabase
    .from("stores")
    .select("*")
    .order("name", { ascending: true });
  if (storesErr) throw storesErr;

  const stores = (storeRows ?? []).map((r) =>
    mapStoreRecord(r as Record<string, unknown>)
  );
  const selectedStore =
    stores.find((s) => s.id === requestedStoreId) ??
    stores.find((s) => s.name.includes("Al Madina")) ??
    stores[0];

  if (!selectedStore) {
    throw new Error("No baqala stores found in Supabase.");
  }

  const [
    { data: invRows, error: invErr },
    { data: catalogRows, error: catalogErr },
    { data: promoRows, error: promoErr },
    { data: orderRows, error: orderErr },
  ] = await Promise.all([
    supabase
      .from("store_inventory")
      .select(
        "id, store_id, sku_id, current_stock_qty, avg_daily_sales_qty, last_ordered_qty, last_ordered_at, skus(id, barcode, name_en, name_ar, brand, category, unit_label, base_unit_price_aed, is_new_launch, warehouse_stock_qty)"
      )
      .eq("store_id", selectedStore.id),
    supabase
      .from("skus")
      .select(
        "id, barcode, name_en, name_ar, brand, category, unit_label, base_unit_price_aed, is_new_launch, warehouse_stock_qty"
      )
      .eq("active", true)
      .order("name_en", { ascending: true }),
    supabase
      .from("supplier_promotions")
      .select(
        "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, platform_commission_pct, budget_remaining_aed, pitch_hint_en, active, suppliers(company_name), skus(id, barcode, name_en, brand, unit_label, base_unit_price_aed)"
      )
      .eq("active", true),
    supabase
      .from("orders")
      .select(
        "id, store_order_number, store_id, source_channel, status, fulfillment_status, customer_name, customer_phone, subtotal_aed, discount_aed, vat_aed, total_aed, platform_commission_aed, created_at, order_items(id, sku_id, promotion_id, qty, unit_price_aed, discount_aed, line_total_aed, skus(name_en, unit_label))"
      )
      .eq("store_id", selectedStore.id)
      .order("created_at", { ascending: false })
      .limit(15),
  ]);

  if (invErr) throw invErr;
  if (catalogErr) throw catalogErr;
  if (promoErr) throw promoErr;
  if (orderErr) throw orderErr;

  const catalogSkus: CatalogSkuView[] = (catalogRows ?? []).map((raw) => {
    const sku = raw as Record<string, unknown>;
    const skuId = String(sku.id);
    const barcode = String(sku.barcode ?? "");
    const nameEn = String(sku.name_en ?? "Unknown SKU");
    return {
      skuId,
      skuCode: resolveSkuCodeFromRow(barcode, nameEn, skuId),
      barcode,
      nameEn,
      nameAr: String(sku.name_ar ?? nameEn),
      brand: String(sku.brand ?? ""),
      category: String(sku.category ?? "General"),
      unitLabel: String(sku.unit_label ?? "unit"),
      unitPriceAed: Number(sku.base_unit_price_aed ?? 0),
      isNewLaunch: Boolean(sku.is_new_launch),
      warehouseStockQty: Number(sku.warehouse_stock_qty ?? 0),
    };
  });

  const inventory: StoreInventoryView[] = (invRows ?? [])
    .map((raw) => {
      const row = raw as Record<string, unknown>;
      const skuRaw = Array.isArray(row.skus) ? row.skus[0] : row.skus;
      const sku = (skuRaw ?? {}) as Record<string, unknown>;
      const currentStockQty = Number(row.current_stock_qty ?? 0);
      const avgDailySalesQty = Number(row.avg_daily_sales_qty ?? 0);
      const daysRemaining =
        avgDailySalesQty > 0
          ? Number((currentStockQty / avgDailySalesQty).toFixed(1))
          : 99;
      const isLowStock = avgDailySalesQty > 0 && daysRemaining < 4;
      const skuId = String(row.sku_id);
      const barcode = String(sku.barcode ?? "");
      const nameEn = String(sku.name_en ?? "Unknown SKU");

      return {
        id: String(row.id),
        storeId: String(row.store_id),
        skuId,
        skuCode: resolveSkuCodeFromRow(barcode, nameEn, skuId),
        barcode,
        nameEn,
        nameAr: String(sku.name_ar ?? nameEn),
        brand: String(sku.brand ?? ""),
        category: String(sku.category ?? "General"),
        unitLabel: String(sku.unit_label ?? "unit"),
        unitPriceAed: Number(sku.base_unit_price_aed ?? 0),
        isNewLaunch: Boolean(sku.is_new_launch),
        warehouseStockQty: Number(sku.warehouse_stock_qty ?? 0),
        currentStockQty,
        avgDailySalesQty,
        daysRemaining,
        isLowStock,
        recommendedOrderQty: computeRecommendedQty(
          currentStockQty,
          avgDailySalesQty
        ),
        lastOrderedQty:
          row.last_ordered_qty != null ? Number(row.last_ordered_qty) : null,
        lastOrderedAt:
          row.last_ordered_at != null ? String(row.last_ordered_at) : null,
      };
    })
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  const promotions: StorePromotionView[] = (promoRows ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const supRaw = Array.isArray(row.suppliers)
      ? row.suppliers[0]
      : row.suppliers;
    const skuRaw = Array.isArray(row.skus) ? row.skus[0] : row.skus;
    const sup = (supRaw ?? {}) as Record<string, unknown>;
    const sku = (skuRaw ?? {}) as Record<string, unknown>;
    const skuId = String(row.sku_id);
    const barcode = String(sku.barcode ?? "");
    const skuName = String(sku.name_en ?? "Unknown SKU");

    return {
      id: String(row.id),
      supplierId: String(row.supplier_id),
      supplierName: String(sup.company_name ?? "FMCG Supplier"),
      skuId,
      skuCode: resolveSkuCodeFromRow(barcode, skuName, skuId),
      skuName,
      brand: String(sku.brand ?? ""),
      unitLabel: String(sku.unit_label ?? "unit"),
      unitPriceAed: Number(sku.base_unit_price_aed ?? 0),
      promoType:
        row.promo_type === PROMO_TYPES.NEW_BRAND_BONUS
          ? PROMO_TYPES.NEW_BRAND_BONUS
          : PROMO_TYPES.VOLUME_TIER,
      triggerMinQty: Number(row.trigger_min_qty ?? 0),
      targetPromoQty: Number(row.target_promo_qty ?? 0),
      discountPct: Number(row.discount_pct ?? 0),
      platformCommissionPct: Number(row.platform_commission_pct ?? 2.5),
      budgetRemainingAed: Number(row.budget_remaining_aed ?? 0),
      pitchHintEn: String(row.pitch_hint_en ?? ""),
      active: Boolean(row.active),
    };
  });

  const recentOrders: StoreOrderView[] = (orderRows ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const itemsRaw = Array.isArray(row.order_items) ? row.order_items : [];
    const items: OrderItemView[] = itemsRaw.map((itemRaw) => {
      const it = itemRaw as Record<string, unknown>;
      const skuNested = Array.isArray(it.skus) ? it.skus[0] : it.skus;
      const skuObj = (skuNested ?? {}) as Record<string, unknown>;
      return {
        id: String(it.id),
        skuId: String(it.sku_id),
        skuName: String(skuObj.name_en ?? "SKU"),
        unitLabel: String(skuObj.unit_label ?? "unit"),
        promotionId: it.promotion_id ? String(it.promotion_id) : null,
        qty: Number(it.qty),
        unitPriceAed: Number(it.unit_price_aed),
        discountAed: Number(it.discount_aed),
        lineTotalAed: Number(it.line_total_aed),
      };
    });

    return {
      id: String(row.id),
      storeOrderNumber: Number(row.store_order_number ?? 1001),
      storeId: String(row.store_id),
      sourceChannel: String(row.source_channel),
      status: String(row.status),
      fulfillmentStatus: String(row.fulfillment_status ?? "confirmed"),
      customerName: row.customer_name ? String(row.customer_name) : null,
      customerPhone: row.customer_phone ? String(row.customer_phone) : null,
      subtotalAed: Number(row.subtotal_aed),
      discountAed: Number(row.discount_aed),
      vatAed: Number(row.vat_aed),
      totalAed: Number(row.total_aed),
      platformCommissionAed: Number(row.platform_commission_aed),
      createdAt: String(row.created_at),
      items,
    };
  });

  const tdraStatus = evaluateTdraCompliance({
    storeName: selectedStore.name,
    voiceOptIn: selectedStore.voiceOptIn,
  });

  return {
    storageMode: "supabase",
    stores,
    selectedStore,
    inventory,
    catalogSkus,
    promotions,
    recentOrders,
    tdraStatus,
  };
}

export async function updateStoreVoicePreferences(params: {
  storeId: string;
  voiceOptIn?: boolean;
  preferredLanguage?: SupportedVoiceLanguage;
}): Promise<StoreRecord> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const patch: Record<string, unknown> = {};
  if (typeof params.voiceOptIn === "boolean") {
    patch.voice_opt_in = params.voiceOptIn;
  }
  if (params.preferredLanguage) {
    patch.preferred_language = params.preferredLanguage;
  }

  const { data, error } = await supabase
    .from("stores")
    .update(patch)
    .eq("id", params.storeId)
    .select("*")
    .single();

  if (error || !data) {
    throw error ?? new Error("Failed to update store settings.");
  }

  return mapStoreRecord(data as Record<string, unknown>);
}

export interface CreateOrderItemRequest {
  skuId: string;
  qty: number;
  promotionId?: string | null;
}

export async function createConfirmedStoreOrder(params: {
  storeId: string;
  sourceChannel: "APP" | "VOICE_AGENT" | "WHATSAPP";
  items: CreateOrderItemRequest[];
  customerName?: string | null;
  customerPhone?: string | null;
}): Promise<{ order: StoreOrderView; summary: CartTotalsSummary }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  if (!params.items || params.items.length === 0) {
    throw new Error("Order must contain at least one item.");
  }

  // Fetch authoritative SKUs and active promotions from Supabase (never trust client pricing).
  const skuIds = Array.from(new Set(params.items.map((i) => i.skuId)));
  const [{ data: skuRows, error: skuErr }, { data: promoRows, error: promoErr }] =
    await Promise.all([
      supabase
        .from("skus")
        .select("id, name_en, unit_label, base_unit_price_aed, warehouse_stock_qty")
        .in("id", skuIds),
      supabase
        .from("supplier_promotions")
        .select("*")
        .eq("active", true)
        .in("sku_id", skuIds),
    ]);

  if (skuErr) throw skuErr;
  if (promoErr) throw promoErr;

  const skuById = new Map(
    (skuRows ?? []).map((r) => [String(r.id), r as Record<string, unknown>])
  );
  const promosBySkuId = new Map<string, Array<Record<string, unknown>>>();
  for (const p of promoRows ?? []) {
    const rec = p as Record<string, unknown>;
    const key = String(rec.sku_id);
    const list = promosBySkuId.get(key) ?? [];
    list.push(rec);
    promosBySkuId.set(key, list);
  }

  const cartInputs = params.items.map((reqItem) => {
    const sku = skuById.get(reqItem.skuId);
    if (!sku) {
      throw new Error(`Unknown SKU ID: ${reqItem.skuId}`);
    }
    const qty = Number(reqItem.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Invalid quantity for ${String(sku.name_en)}`);
    }

    const availablePromos = promosBySkuId.get(reqItem.skuId) ?? [];
    // Qualify promotion either by explicit promotionId (if qty meets target_promo_qty) or highest matching promo tier.
    const explicitPromo = reqItem.promotionId
      ? availablePromos.find((p) => String(p.id) === reqItem.promotionId)
      : undefined;
    const qualifyingPromos = availablePromos
      .filter((p) => qty >= Number(p.target_promo_qty))
      .sort((a, b) => Number(b.discount_pct) - Number(a.discount_pct));

    const appliedPromo =
      explicitPromo && qty >= Number(explicitPromo.target_promo_qty)
        ? explicitPromo
        : qualifyingPromos[0];

    return {
      skuId: reqItem.skuId,
      skuName: String(sku.name_en),
      unitLabel: String(sku.unit_label),
      qty,
      unitPriceAed: Number(sku.base_unit_price_aed),
      discountPct: appliedPromo ? Number(appliedPromo.discount_pct) : 0,
      promotionId: appliedPromo ? String(appliedPromo.id) : null,
      platformCommissionPct: appliedPromo
        ? Number(appliedPromo.platform_commission_pct ?? 2.5)
        : 0,
    };
  });

  const summary = calculateCartTotals(cartInputs);

  // Allocate sequential per-store order number (1001+) via Supabase RPC
  const { data: allocatedNum, error: rpcErr } = await supabase.rpc(
    "allocate_store_order_number",
    { p_store_id: params.storeId }
  );
  if (rpcErr || allocatedNum == null) {
    throw rpcErr ?? new Error("Failed to allocate sequential store order number.");
  }
  const storeOrderNumber = Number(allocatedNum);

  // Insert into `orders`
  const { data: orderRow, error: orderInsErr } = await supabase
    .from("orders")
    .insert({
      store_id: params.storeId,
      store_order_number: storeOrderNumber,
      source_channel: params.sourceChannel,
      status: "CONFIRMED",
      fulfillment_status: "confirmed",
      customer_name: params.customerName ?? null,
      customer_phone: params.customerPhone ?? null,
      subtotal_aed: summary.grossSubtotalAed,
      discount_aed: summary.discountAed,
      vat_aed: summary.vatAed,
      total_aed: summary.totalAed,
      platform_commission_aed: summary.platformCommissionAed,
    })
    .select("*")
    .single();

  if (orderInsErr || !orderRow) {
    throw orderInsErr ?? new Error("Failed to insert order.");
  }

  const orderId = String(orderRow.id);

  // Insert `order_items`
  const itemInserts = summary.lines.map((line) => ({
    order_id: orderId,
    sku_id: line.skuId,
    promotion_id: line.promotionId,
    qty: line.qty,
    unit_price_aed: line.unitPriceAed,
    discount_aed: line.discountAed,
    line_total_aed: line.netLineAed,
  }));

  const { data: insertedItems, error: itemInsErr } = await supabase
    .from("order_items")
    .insert(itemInserts)
    .select("id, sku_id, promotion_id, qty, unit_price_aed, discount_aed, line_total_aed");

  if (itemInsErr) {
    throw itemInsErr;
  }

  // Update store_inventory.last_ordered_qty & decrement skus.warehouse_stock_qty
  const nowIso = new Date().toISOString();
  await Promise.all(
    summary.lines.flatMap((line) => {
      const sku = skuById.get(line.skuId);
      const currentWarehouseQty = Number(sku?.warehouse_stock_qty ?? 0);
      const nextWarehouseQty = Math.max(0, currentWarehouseQty - line.qty);
      return [
        supabase
          .from("store_inventory")
          .update({
            last_ordered_qty: line.qty,
            last_ordered_at: nowIso,
            updated_at: nowIso,
          })
          .eq("store_id", params.storeId)
          .eq("sku_id", line.skuId),
        supabase
          .from("skus")
          .update({ warehouse_stock_qty: nextWarehouseQty })
          .eq("id", line.skuId),
      ];
    })
  );

  const itemsView: OrderItemView[] = (insertedItems ?? []).map((it) => {
    const sku = skuById.get(String(it.sku_id));
    return {
      id: String(it.id),
      skuId: String(it.sku_id),
      skuName: String(sku?.name_en ?? "SKU"),
      unitLabel: String(sku?.unit_label ?? "unit"),
      promotionId: it.promotion_id ? String(it.promotion_id) : null,
      qty: Number(it.qty),
      unitPriceAed: Number(it.unit_price_aed),
      discountAed: Number(it.discount_aed),
      lineTotalAed: Number(it.line_total_aed),
    };
  });

  return {
    summary,
    order: {
      id: orderId,
      storeOrderNumber: Number(orderRow.store_order_number ?? storeOrderNumber),
      storeId: String(orderRow.store_id),
      sourceChannel: String(orderRow.source_channel),
      status: String(orderRow.status),
      fulfillmentStatus: String(orderRow.fulfillment_status ?? "confirmed"),
      customerName: orderRow.customer_name ? String(orderRow.customer_name) : null,
      customerPhone: orderRow.customer_phone ? String(orderRow.customer_phone) : null,
      subtotalAed: Number(orderRow.subtotal_aed),
      discountAed: Number(orderRow.discount_aed),
      vatAed: Number(orderRow.vat_aed),
      totalAed: Number(orderRow.total_aed),
      platformCommissionAed: Number(orderRow.platform_commission_aed),
      createdAt: String(orderRow.created_at),
      items: itemsView,
    },
  };
}
