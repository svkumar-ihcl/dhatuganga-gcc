import { aedToFils, filsToAed } from "./pricing";
import { getSupabaseAdminClient } from "./supabaseAdmin";
import type {
  SuperadminStoreRow,
  SuperadminUserRow,
} from "@/components/SuperadminClient";

export interface DailyTrendPoint {
  dateKey: string;
  label: string;
  ordersCount: number;
  gmvInclVatAed: number;
}

export interface EmirateBreakdownPoint {
  emirate: string;
  ordersCount: number;
  gmvInclVatAed: number;
  sharePct: number;
}

export interface LanguageBreakdownPoint {
  codeSwitch: string;
  label: string;
  ordersCount: number;
  gmvInclVatAed: number;
  sharePct: number;
}

export interface TopSkuRow {
  skuId: string;
  nameEn: string;
  brand: string;
  unitLabel: string;
  unitsSold: number;
  gmvAed: number;
  warehouseStockQty: number;
  isLowWarehouseStock: boolean;
}

export interface PromoBurnRow {
  id: string;
  supplierName: string;
  skuName: string;
  promoType: string;
  triggerMinQty: number;
  targetPromoQty: number;
  discountPct: number;
  platformCommissionPct: number;
  budgetRemainingAed: number;
  active: boolean;
}

export interface GlobalOrderFeedRow {
  id: string;
  storeId: string;
  storeName: string;
  emirate: string;
  storeOrderNumber: number;
  sourceChannel: string;
  fulfillmentStatus: string;
  subtotalAed: number;
  discountAed: number;
  vatAed: number;
  totalAed: number;
  platformCommissionAed: number;
  createdAt: string;
}

export interface SuperadminOverviewData {
  kpis: {
    totalGmvExclVatAed: number;
    totalGmvInclVatAed: number;
    totalVatAed: number;
    platformCommissionAed: number;
    totalOrders: number;
    aovInclVatAed: number;
    activeStoresCount: number;
    activeSuppliersCount: number;
    voiceAiSharePct: number;
    storefrontSharePct: number;
  };
  dailyTrend: DailyTrendPoint[];
  emirateBreakdown: EmirateBreakdownPoint[];
  languageBreakdown: LanguageBreakdownPoint[];
  topSkus: TopSkuRow[];
  promoBurn: PromoBurnRow[];
  recentOrders: GlobalOrderFeedRow[];
  users: SuperadminUserRow[];
  stores: SuperadminStoreRow[];
}

const LANGUAGE_DISPLAY: Record<string, string> = {
  hinglish: "Hinglish (Hindi + EN)",
  arabic_english: "Gulf Arabic + EN",
  arabizi_english: "Gulf Arabic + EN",
  manglish: "Manglish (Malayalam + EN)",
  english: "Indian / GCC English",
  hi: "Hinglish (Hindi + EN)",
  ar: "Gulf Arabic + EN",
  ml: "Manglish (Malayalam + EN)",
  en: "Indian / GCC English",
};

function toGstDateKey(isoOrDate: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate);
}

function toShortDateLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dubai",
    month: "short",
    day: "numeric",
  }).format(date);
}

function unwrapSingle<T>(val: T | T[] | null): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

export async function getSuperadminOverview(): Promise<SuperadminOverviewData> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const [
    { data: ordersData, error: oErr },
    { data: orderItemsData, error: oiErr },
    { data: storesData, error: sErr },
    { data: suppliersData, error: supErr },
    { data: skusData, error: skuErr },
    { data: promosData, error: pErr },
    { data: usersData, error: uErr },
  ] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, store_id, store_order_number, source_channel, status, fulfillment_status, subtotal_aed, discount_aed, vat_aed, total_aed, platform_commission_aed, created_at"
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("order_items")
      .select("id, order_id, sku_id, promotion_id, qty, unit_price_aed, discount_aed, line_total_aed"),
    supabase
      .from("stores")
      .select(
        "id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number"
      )
      .order("name", { ascending: true }),
    supabase.from("suppliers").select("id, company_name"),
    supabase
      .from("skus")
      .select("id, name_en, brand, unit_label, warehouse_stock_qty"),
    supabase
      .from("supplier_promotions")
      .select(
        "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, platform_commission_pct, budget_remaining_aed, active, suppliers(company_name), skus(name_en, brand, unit_label)"
      ),
    supabase
      .from("app_users")
      .select(
        "id, email, full_name, phone_e164, role, store_id, supplier_id, preferred_code_switch, active, created_at, stores(id, name, owner_name, emirate, area, phone_e164, preferred_language, voice_opt_in, next_order_number)"
      )
      .order("created_at", { ascending: false }),
  ]);

  if (oErr) throw oErr;
  if (oiErr) throw oiErr;
  if (sErr) throw sErr;
  if (supErr) throw supErr;
  if (skuErr) throw skuErr;
  if (pErr) throw pErr;
  if (uErr) throw uErr;

  const stores = (storesData ?? []) as unknown as SuperadminStoreRow[];
  const users = (usersData ?? []) as unknown as SuperadminUserRow[];
  const orders = (ordersData ?? []) as Array<Record<string, unknown>>;
  const orderItems = (orderItemsData ?? []) as Array<Record<string, unknown>>;
  const skus = (skusData ?? []) as Array<Record<string, unknown>>;
  const promos = (promosData ?? []) as Array<Record<string, unknown>>;

  const storeById = new Map(stores.map((s) => [s.id, s]));
  const skuById = new Map(skus.map((s) => [String(s.id), s]));
  const promoById = new Map(promos.map((p) => [String(p.id), p]));

  const storeCodeSwitchMap = new Map<string, string>();
  for (const u of users) {
    if (u.store_id && u.preferred_code_switch) {
      storeCodeSwitchMap.set(u.store_id, u.preferred_code_switch);
    }
  }

  // Build 14-day GST buckets
  const now = new Date();
  const dailyMap = new Map<
    string,
    { label: string; ordersCount: number; gmvInclVatFils: number }
  >();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = toGstDateKey(d);
    dailyMap.set(key, {
      label: toShortDateLabel(d),
      ordersCount: 0,
      gmvInclVatFils: 0,
    });
  }

  let totalGmvExclVatFils = 0;
  let totalGmvInclVatFils = 0;
  let totalVatFils = 0;
  let totalCommissionFils = 0;
  let voiceAiCount = 0;
  let storefrontCount = 0;

  const emirateFils = new Map<string, { ordersCount: number; gmvFils: number }>();
  const langFils = new Map<string, { ordersCount: number; gmvFils: number }>();

  // Precompute fallback commission per order from promoted order_items
  const fallbackCommByOrderId = new Map<string, number>();
  for (const item of orderItems) {
    if (!item.promotion_id) continue;
    const promo = promoById.get(String(item.promotion_id));
    if (!promo) continue;
    const commPct = Number(promo.platform_commission_pct ?? 2.5);
    const lineNetFils = aedToFils(Number(item.line_total_aed ?? 0));
    const commFils = Math.round((lineNetFils * commPct) / 100);
    const orderId = String(item.order_id);
    fallbackCommByOrderId.set(
      orderId,
      (fallbackCommByOrderId.get(orderId) ?? 0) + commFils
    );
  }

  const recentOrders: GlobalOrderFeedRow[] = [];

  for (const o of orders) {
    const orderId = String(o.id);
    const storeId = String(o.store_id);
    const store = storeById.get(storeId);
    const emirate = store?.emirate ?? "Dubai";
    const codeSwitch =
      storeCodeSwitchMap.get(storeId) ??
      store?.preferred_language ??
      "hinglish";

    const subtotalFils = aedToFils(Number(o.subtotal_aed ?? 0));
    const discountFils = aedToFils(Number(o.discount_aed ?? 0));
    const vatFils = aedToFils(Number(o.vat_aed ?? 0));
    const totalFils = aedToFils(Number(o.total_aed ?? 0));
    const storedCommFils = aedToFils(Number(o.platform_commission_aed ?? 0));
    const effectiveCommFils =
      storedCommFils > 0
        ? storedCommFils
        : fallbackCommByOrderId.get(orderId) ?? 0;

    totalGmvExclVatFils += subtotalFils - discountFils;
    totalGmvInclVatFils += totalFils;
    totalVatFils += vatFils;
    totalCommissionFils += effectiveCommFils;

    const channel = String(o.source_channel ?? "APP");
    if (channel === "VOICE_AGENT") voiceAiCount++;
    if (channel === "APP") storefrontCount++;

    if (o.created_at) {
      const dateKey = toGstDateKey(String(o.created_at));
      const bucket = dailyMap.get(dateKey);
      if (bucket) {
        bucket.ordersCount += 1;
        bucket.gmvInclVatFils += totalFils;
      }
    }

    const em = emirateFils.get(emirate) ?? { ordersCount: 0, gmvFils: 0 };
    em.ordersCount += 1;
    em.gmvFils += totalFils;
    emirateFils.set(emirate, em);

    const lg = langFils.get(codeSwitch) ?? { ordersCount: 0, gmvFils: 0 };
    lg.ordersCount += 1;
    lg.gmvFils += totalFils;
    langFils.set(codeSwitch, lg);

    if (recentOrders.length < 25) {
      recentOrders.push({
        id: orderId,
        storeId,
        storeName: store?.name ?? "Baqala Store",
        emirate,
        storeOrderNumber: Number(o.store_order_number ?? 1001),
        sourceChannel: channel,
        fulfillmentStatus: String(o.fulfillment_status ?? "confirmed"),
        subtotalAed: filsToAed(subtotalFils),
        discountAed: filsToAed(discountFils),
        vatAed: filsToAed(vatFils),
        totalAed: filsToAed(totalFils),
        platformCommissionAed: filsToAed(effectiveCommFils),
        createdAt: String(o.created_at ?? ""),
      });
    }
  }

  // Top Selling SKUs
  const skuAgg = new Map<string, { unitsSold: number; gmvFils: number }>();
  for (const item of orderItems) {
    const skuId = String(item.sku_id);
    const cur = skuAgg.get(skuId) ?? { unitsSold: 0, gmvFils: 0 };
    cur.unitsSold += Number(item.qty ?? 0);
    cur.gmvFils += aedToFils(Number(item.line_total_aed ?? 0));
    skuAgg.set(skuId, cur);
  }

  const topSkus: TopSkuRow[] = Array.from(skuAgg.entries())
    .map(([skuId, stats]) => {
      const sku = skuById.get(skuId);
      const warehouseStockQty = Number(sku?.warehouse_stock_qty ?? 0);
      return {
        skuId,
        nameEn: String(sku?.name_en ?? "SKU"),
        brand: String(sku?.brand ?? ""),
        unitLabel: String(sku?.unit_label ?? "unit"),
        unitsSold: stats.unitsSold,
        gmvAed: filsToAed(stats.gmvFils),
        warehouseStockQty,
        isLowWarehouseStock: warehouseStockQty < 100,
      };
    })
    .sort((a, b) => b.gmvAed - a.gmvAed)
    .slice(0, 10);

  // Promo Burn Tracker
  const promoBurn: PromoBurnRow[] = promos.map((p) => {
    const sup = unwrapSingle(
      p.suppliers as { company_name?: string } | Array<{ company_name?: string }> | null
    );
    const sku = unwrapSingle(
      p.skus as { name_en?: string } | Array<{ name_en?: string }> | null
    );
    return {
      id: String(p.id),
      supplierName: String(sup?.company_name ?? "Supplier"),
      skuName: String(sku?.name_en ?? "SKU"),
      promoType: String(p.promo_type ?? "VOLUME_TIER"),
      triggerMinQty: Number(p.trigger_min_qty ?? 0),
      targetPromoQty: Number(p.target_promo_qty ?? 0),
      discountPct: Number(p.discount_pct ?? 0),
      platformCommissionPct: Number(p.platform_commission_pct ?? 2.5),
      budgetRemainingAed: Number(p.budget_remaining_aed ?? 0),
      active: Boolean(p.active),
    };
  });

  const totalOrders = orders.length;
  const aovInclVatAed =
    totalOrders > 0
      ? filsToAed(Math.round(totalGmvInclVatFils / totalOrders))
      : 0;

  const dailyTrend: DailyTrendPoint[] = Array.from(dailyMap.entries()).map(
    ([dateKey, v]) => ({
      dateKey,
      label: v.label,
      ordersCount: v.ordersCount,
      gmvInclVatAed: filsToAed(v.gmvInclVatFils),
    })
  );

  const emirateBreakdown: EmirateBreakdownPoint[] = Array.from(
    emirateFils.entries()
  )
    .map(([emirate, v]) => ({
      emirate,
      ordersCount: v.ordersCount,
      gmvInclVatAed: filsToAed(v.gmvFils),
      sharePct:
        totalGmvInclVatFils > 0
          ? Math.round((v.gmvFils / totalGmvInclVatFils) * 100)
          : 0,
    }))
    .sort((a, b) => b.gmvInclVatAed - a.gmvInclVatAed);

  const languageBreakdown: LanguageBreakdownPoint[] = Array.from(
    langFils.entries()
  )
    .map(([codeSwitch, v]) => ({
      codeSwitch,
      label: LANGUAGE_DISPLAY[codeSwitch] ?? codeSwitch,
      ordersCount: v.ordersCount,
      gmvInclVatAed: filsToAed(v.gmvFils),
      sharePct:
        totalGmvInclVatFils > 0
          ? Math.round((v.gmvFils / totalGmvInclVatFils) * 100)
          : 0,
    }))
    .sort((a, b) => b.gmvInclVatAed - a.gmvInclVatAed);

  return {
    kpis: {
      totalGmvExclVatAed: filsToAed(totalGmvExclVatFils),
      totalGmvInclVatAed: filsToAed(totalGmvInclVatFils),
      totalVatAed: filsToAed(totalVatFils),
      platformCommissionAed: filsToAed(totalCommissionFils),
      totalOrders,
      aovInclVatAed,
      activeStoresCount: stores.length,
      activeSuppliersCount: (suppliersData ?? []).length,
      voiceAiSharePct:
        totalOrders > 0 ? Math.round((voiceAiCount / totalOrders) * 100) : 0,
      storefrontSharePct:
        totalOrders > 0 ? Math.round((storefrontCount / totalOrders) * 100) : 0,
    },
    dailyTrend,
    emirateBreakdown,
    languageBreakdown,
    topSkus,
    promoBurn,
    recentOrders,
    users,
    stores,
  };
}
