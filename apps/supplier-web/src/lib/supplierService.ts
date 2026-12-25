import type { SessionUser } from "./auth";
import { PROMO_TYPES, PromoType } from "./catalog";
import { UAE_VAT_RATE, aedToFils, filsToAed } from "./pricing";
import { getSupabaseAdminClient } from "./supabaseAdmin";
import {
  type SupplierWishlistDemandGroup,
  listSupplierWishlistDemand,
} from "./wishlistService";

export interface SupplierProfile {
  id: string;
  companyName: string;
  trnNumber: string | null;
  contactPhone: string;
  walletBalanceAed: number;
}

export interface SupplierSkuRow {
  id: string;
  supplierId: string;
  skuCode: string;
  barcode: string;
  nameEn: string;
  nameAr: string;
  brand: string;
  category: string;
  unitLabel: string;
  unitPriceAed: number;
  vatRate: number;
  isNewLaunch: boolean;
  active: boolean;
  warehouseStockQty: number;
}

export interface SupplierPromotionItem {
  id: string;
  supplierId: string;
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

export interface SupplierOrderLineItem {
  id: string;
  skuId: string;
  skuName: string;
  brand: string;
  unitLabel: string;
  qty: number;
  unitPriceAed: number;
  discountAed: number;
  netLineAed: number;
}

export interface SupplierStoreOrder {
  orderId: string;
  storeOrderNumber: number;
  storeId: string;
  storeName: string;
  emirate: string;
  area: string;
  storePhone: string;
  sourceChannel: string;
  fulfillmentStatus: string;
  isHistorical: boolean;
  createdAt: string;
  supplierGrossAed: number;
  supplierDiscountAed: number;
  supplierNetExclVatAed: number;
  supplierVatAed: number;
  supplierTotalInclVatAed: number;
  items: SupplierOrderLineItem[];
}

export interface SupplierStoreBuyerSummary {
  storeId: string;
  storeName: string;
  emirate: string;
  area: string;
  ordersCount: number;
  revenueInclVatAed: number;
}

export interface SupplierTopSkuSummary {
  skuId: string;
  nameEn: string;
  brand: string;
  unitLabel: string;
  unitsSold: number;
  revenueExclVatAed: number;
  warehouseStockQty: number;
}

export interface SupplierDashboardData {
  supplier: SupplierProfile;
  allSuppliers: SupplierProfile[];
  kpis: {
    revenueExclVatAed: number;
    revenueInclVatAed: number;
    vatAed: number;
    uniqueStoresCount: number;
    activeOrdersCount: number;
    historicalOrdersCount: number;
    totalOrdersCount: number;
    walletBalanceAed: number;
  };
  skus: SupplierSkuRow[];
  promotions: SupplierPromotionItem[];
  orders: SupplierStoreOrder[];
  storeBreakdown: SupplierStoreBuyerSummary[];
  topSkus: SupplierTopSkuSummary[];
  wishlistDemand: SupplierWishlistDemandGroup[];
  wishlistWaitingStores: number;
  wishlistTableReady: boolean;
}

function unwrapSingle<T>(val: T | T[] | null): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function mapSupplierProfile(row: Record<string, unknown>): SupplierProfile {
  return {
    id: String(row.id),
    companyName: String(row.company_name),
    trnNumber: row.trn_number ? String(row.trn_number) : null,
    contactPhone: String(row.contact_phone ?? ""),
    walletBalanceAed: Number(row.wallet_balance_aed ?? 0),
  };
}

/**
 * Resolves the authoritative supplier_id for the current session:
 * - `supplier` role: strictly locked to their own `supplier_id` (or matching `contact_phone`).
 * - `superadmin` role: allows optional `requestedSupplierId`, defaulting to first supplier.
 */
export async function resolveActiveSupplierId(
  session: SessionUser,
  requestedSupplierId?: string | null
): Promise<string> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  if (session.role === "supplier") {
    if (session.supplierId) {
      return session.supplierId;
    }

    const { data: userRow } = await supabase
      .from("app_users")
      .select("supplier_id, phone_e164")
      .eq("id", session.userId)
      .maybeSingle();

    if (userRow?.supplier_id) {
      return String(userRow.supplier_id);
    }

    if (userRow?.phone_e164) {
      const { data: matchedSup } = await supabase
        .from("suppliers")
        .select("id")
        .eq("contact_phone", String(userRow.phone_e164))
        .limit(1)
        .maybeSingle();
      if (matchedSup?.id) {
        return String(matchedSup.id);
      }
    }

    throw new Error("No supplier tenant linked to this supplier account.");
  }

  // superadmin
  if (requestedSupplierId) {
    return requestedSupplierId;
  }

  const { data: firstSup, error } = await supabase
    .from("suppliers")
    .select("id")
    .order("company_name", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error || !firstSup?.id) {
    throw error ?? new Error("No suppliers found in Supabase.");
  }

  return String(firstSup.id);
}

export async function getSupplierDashboardData(
  session: SessionUser,
  requestedSupplierId?: string | null
): Promise<SupplierDashboardData> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const activeSupplierId = await resolveActiveSupplierId(
    session,
    requestedSupplierId
  );

  const [
    { data: supplierRow, error: supErr },
    { data: allSupRows, error: allSupErr },
    { data: skuRows, error: skuErr },
    { data: promoRows, error: promoErr },
    wishlistDemandResult,
  ] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, company_name, trn_number, contact_phone, wallet_balance_aed")
      .eq("id", activeSupplierId)
      .single(),
    session.role === "superadmin"
      ? supabase
          .from("suppliers")
          .select(
            "id, company_name, trn_number, contact_phone, wallet_balance_aed"
          )
          .order("company_name", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("skus")
      .select(
        "id, supplier_id, barcode, name_en, name_ar, brand, category, unit_label, base_unit_price_aed, vat_rate, is_new_launch, active, warehouse_stock_qty"
      )
      .eq("supplier_id", activeSupplierId)
      .order("name_en", { ascending: true }),
    supabase
      .from("supplier_promotions")
      .select(
        "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, platform_commission_pct, budget_remaining_aed, pitch_hint_en, active, skus(id, barcode, name_en, brand, unit_label, base_unit_price_aed)"
      )
      .eq("supplier_id", activeSupplierId),
    listSupplierWishlistDemand(activeSupplierId),
  ]);

  if (supErr || !supplierRow) {
    throw supErr ?? new Error("Supplier profile not found.");
  }
  if (allSupErr) throw allSupErr;
  if (skuErr) throw skuErr;
  if (promoErr) throw promoErr;

  const supplier = mapSupplierProfile(supplierRow as Record<string, unknown>);
  const allSuppliers = (allSupRows ?? []).map((r) =>
    mapSupplierProfile(r as Record<string, unknown>)
  );

  const skus: SupplierSkuRow[] = (skuRows ?? []).map((raw) => {
    const r = raw as Record<string, unknown>;
    const barcode = String(r.barcode ?? "");
    return {
      id: String(r.id),
      supplierId: String(r.supplier_id),
      skuCode: barcode || String(r.id),
      barcode,
      nameEn: String(r.name_en),
      nameAr: String(r.name_ar ?? r.name_en),
      brand: String(r.brand),
      category: String(r.category),
      unitLabel: String(r.unit_label),
      unitPriceAed: Number(r.base_unit_price_aed ?? 0),
      vatRate: Number(r.vat_rate ?? UAE_VAT_RATE),
      isNewLaunch: Boolean(r.is_new_launch),
      active: Boolean(r.active),
      warehouseStockQty: Number(r.warehouse_stock_qty ?? 0),
    };
  });

  const skuById = new Map(skus.map((s) => [s.id, s]));

  const promotions: SupplierPromotionItem[] = (promoRows ?? [])
    .map((raw) => {
      const r = raw as Record<string, unknown>;
      const skuObj = unwrapSingle(
        r.skus as Record<string, unknown> | Array<Record<string, unknown>> | null
      );
      const skuId = String(r.sku_id);
      const fallbackSku = skuById.get(skuId);
      const barcode = String(skuObj?.barcode ?? fallbackSku?.barcode ?? "");

      return {
        id: String(r.id),
        supplierId: String(r.supplier_id),
        skuId,
        skuCode: barcode || skuId,
        skuName: String(skuObj?.name_en ?? fallbackSku?.nameEn ?? "SKU"),
        brand: String(skuObj?.brand ?? fallbackSku?.brand ?? ""),
        unitLabel: String(skuObj?.unit_label ?? fallbackSku?.unitLabel ?? "unit"),
        unitPriceAed: Number(
          skuObj?.base_unit_price_aed ?? fallbackSku?.unitPriceAed ?? 0
        ),
        promoType:
          r.promo_type === PROMO_TYPES.NEW_BRAND_BONUS
            ? PROMO_TYPES.NEW_BRAND_BONUS
            : PROMO_TYPES.VOLUME_TIER,
        triggerMinQty: Number(r.trigger_min_qty ?? 0),
        targetPromoQty: Number(r.target_promo_qty ?? 0),
        discountPct: Number(r.discount_pct ?? 0),
        platformCommissionPct: Number(r.platform_commission_pct ?? 2.5),
        budgetRemainingAed: Number(r.budget_remaining_aed ?? 0),
        pitchHintEn: String(r.pitch_hint_en ?? ""),
        active: Boolean(r.active),
      };
    })
    .reverse();

  // Fetch order_items belonging to this supplier's SKUs
  const supplierSkuIds = skus.map((s) => s.id);
  let orderItemRows: Array<Record<string, unknown>> = [];

  if (supplierSkuIds.length > 0) {
    const { data: oiData, error: oiErr } = await supabase
      .from("order_items")
      .select(
        "id, order_id, sku_id, qty, unit_price_aed, discount_aed, line_total_aed, orders(id, store_id, store_order_number, source_channel, status, fulfillment_status, created_at, stores(id, name, emirate, area, phone_e164))"
      )
      .in("sku_id", supplierSkuIds);

    if (oiErr) throw oiErr;
    orderItemRows = (oiData ?? []) as Array<Record<string, unknown>>;
  }

  // Group by order_id for supplier-scoped store orders
  const groupedOrders = new Map<
    string,
    {
      orderMeta: Record<string, unknown>;
      storeMeta: Record<string, unknown>;
      items: SupplierOrderLineItem[];
      grossFils: number;
      discountFils: number;
      netFils: number;
    }
  >();

  const skuSoldAgg = new Map<string, { unitsSold: number; netFils: number }>();

  for (const row of orderItemRows) {
    const orderObj = unwrapSingle(
      row.orders as Record<string, unknown> | Array<Record<string, unknown>> | null
    );
    if (!orderObj) continue;

    const storeObj = unwrapSingle(
      orderObj.stores as
        | Record<string, unknown>
        | Array<Record<string, unknown>>
        | null
    );

    const orderId = String(row.order_id);
    const skuId = String(row.sku_id);
    const sku = skuById.get(skuId);
    const qty = Number(row.qty ?? 0);
    const unitPriceAed = Number(row.unit_price_aed ?? sku?.unitPriceAed ?? 0);
    const discountAed = Number(row.discount_aed ?? 0);
    const netLineAed = Number(row.line_total_aed ?? 0);

    const lineGrossFils = aedToFils(unitPriceAed) * qty;
    const lineDiscountFils = aedToFils(discountAed);
    const lineNetFils = aedToFils(netLineAed);

    const entry = groupedOrders.get(orderId) ?? {
      orderMeta: orderObj,
      storeMeta: storeObj ?? {},
      items: [],
      grossFils: 0,
      discountFils: 0,
      netFils: 0,
    };

    entry.items.push({
      id: String(row.id),
      skuId,
      skuName: sku?.nameEn ?? "SKU",
      brand: sku?.brand ?? "",
      unitLabel: sku?.unitLabel ?? "unit",
      qty,
      unitPriceAed,
      discountAed,
      netLineAed,
    });
    entry.grossFils += lineGrossFils;
    entry.discountFils += lineDiscountFils;
    entry.netFils += lineNetFils;
    groupedOrders.set(orderId, entry);

    const skuAgg = skuSoldAgg.get(skuId) ?? { unitsSold: 0, netFils: 0 };
    skuAgg.unitsSold += qty;
    skuAgg.netFils += lineNetFils;
    skuSoldAgg.set(skuId, skuAgg);
  }

  let totalRevenueExclVatFils = 0;
  let totalVatFils = 0;
  let totalRevenueInclVatFils = 0;
  let activeOrdersCount = 0;
  let historicalOrdersCount = 0;

  const storeAgg = new Map<
    string,
    {
      storeName: string;
      emirate: string;
      area: string;
      ordersCount: number;
      inclVatFils: number;
    }
  >();

  const orders: SupplierStoreOrder[] = Array.from(groupedOrders.entries())
    .map(([orderId, g]) => {
      const vatFils = Math.round(g.netFils * UAE_VAT_RATE);
      const totalFils = g.netFils + vatFils;
      const fulfillmentStatus = String(
        g.orderMeta.fulfillment_status ?? "confirmed"
      );
      const isHistorical =
        fulfillmentStatus === "delivered" || fulfillmentStatus === "cancelled";

      totalRevenueExclVatFils += g.netFils;
      totalVatFils += vatFils;
      totalRevenueInclVatFils += totalFils;

      if (isHistorical) {
        historicalOrdersCount++;
      } else {
        activeOrdersCount++;
      }

      const storeId = String(g.orderMeta.store_id ?? "");
      const storeName = String(g.storeMeta.name ?? "Baqala Store");
      const emirate = String(g.storeMeta.emirate ?? "Dubai");
      const area = String(g.storeMeta.area ?? "");

      const sa = storeAgg.get(storeId) ?? {
        storeName,
        emirate,
        area,
        ordersCount: 0,
        inclVatFils: 0,
      };
      sa.ordersCount += 1;
      sa.inclVatFils += totalFils;
      storeAgg.set(storeId, sa);

      return {
        orderId,
        storeOrderNumber: Number(g.orderMeta.store_order_number ?? 1001),
        storeId,
        storeName,
        emirate,
        area,
        storePhone: String(g.storeMeta.phone_e164 ?? ""),
        sourceChannel: String(g.orderMeta.source_channel ?? "APP"),
        fulfillmentStatus,
        isHistorical,
        createdAt: String(g.orderMeta.created_at ?? ""),
        supplierGrossAed: filsToAed(g.grossFils),
        supplierDiscountAed: filsToAed(g.discountFils),
        supplierNetExclVatAed: filsToAed(g.netFils),
        supplierVatAed: filsToAed(vatFils),
        supplierTotalInclVatAed: filsToAed(totalFils),
        items: g.items,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const storeBreakdown: SupplierStoreBuyerSummary[] = Array.from(
    storeAgg.entries()
  )
    .map(([storeId, s]) => ({
      storeId,
      storeName: s.storeName,
      emirate: s.emirate,
      area: s.area,
      ordersCount: s.ordersCount,
      revenueInclVatAed: filsToAed(s.inclVatFils),
    }))
    .sort((a, b) => b.revenueInclVatAed - a.revenueInclVatAed);

  const topSkus: SupplierTopSkuSummary[] = skus
    .map((sku) => {
      const agg = skuSoldAgg.get(sku.id) ?? { unitsSold: 0, netFils: 0 };
      return {
        skuId: sku.id,
        nameEn: sku.nameEn,
        brand: sku.brand,
        unitLabel: sku.unitLabel,
        unitsSold: agg.unitsSold,
        revenueExclVatAed: filsToAed(agg.netFils),
        warehouseStockQty: sku.warehouseStockQty,
      };
    })
    .sort((a, b) => b.revenueExclVatAed - a.revenueExclVatAed);

  return {
    supplier,
    allSuppliers,
    kpis: {
      revenueExclVatAed: filsToAed(totalRevenueExclVatFils),
      revenueInclVatAed: filsToAed(totalRevenueInclVatFils),
      vatAed: filsToAed(totalVatFils),
      uniqueStoresCount: storeBreakdown.length,
      activeOrdersCount,
      historicalOrdersCount,
      totalOrdersCount: orders.length,
      walletBalanceAed: supplier.walletBalanceAed,
    },
    skus,
    promotions,
    orders,
    storeBreakdown,
    topSkus,
    wishlistDemand: wishlistDemandResult.groups,
    wishlistWaitingStores: wishlistDemandResult.totalWaitingStores,
    wishlistTableReady: wishlistDemandResult.tableReady,
  };
}
