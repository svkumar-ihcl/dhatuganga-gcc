import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "./auth";
import { PROMO_TYPES } from "./catalog";
import { getSupabaseAdminClient } from "./supabaseAdmin";

export type VersionSource = "manual" | "csv" | "ocr" | "restore";

export interface AdminInventoryRow {
  id: string;
  storeId: string;
  skuId: string;
  barcode: string;
  nameEn: string;
  brand: string;
  category: string;
  unitLabel: string;
  unitPriceAed: number;
  currentStockQty: number;
  avgDailySalesQty: number;
  daysRemaining: number;
  isLowStock: boolean;
  supplierId: string | null;
  supplierName: string;
}

export interface AdminOfferRow {
  id: string;
  supplierId: string;
  supplierName: string;
  skuId: string;
  skuName: string;
  brand: string;
  unitLabel: string;
  unitPriceAed: number;
  promoType: string;
  triggerMinQty: number;
  targetPromoQty: number;
  discountPct: number;
  platformCommissionPct: number;
  budgetRemainingAed: number;
  pitchHintEn: string;
  active: boolean;
  expiresAt: string | null;
}

export interface AdminVersionRow {
  id: string;
  entityType: "inventory" | "offers";
  storeId: string | null;
  supplierId: string | null;
  versionNumber: number;
  source: VersionSource;
  changeSummary: string;
  snapshotJson: unknown[];
  createdBy: string;
  createdAt: string;
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as { code?: unknown }).code ?? "");
  const msg = String((err as { message?: unknown }).message ?? "").toLowerCase();
  return code === "42P01" || code === "PGRST205" || msg.includes("does not exist");
}

export async function resolveAdminStoreId(
  session: SessionUser,
  requestedStoreId?: string | null
): Promise<string | null> {
  if (session.role === "store_owner" && session.storeId) {
    return session.storeId;
  }
  if (requestedStoreId && session.role === "superadmin") {
    return requestedStoreId;
  }
  if (session.storeId) return session.storeId;

  const supabase = getSupabaseAdminClient();
  if (!supabase) return null;
  const { data: alMadina } = await supabase
    .from("stores")
    .select("id")
    .ilike("name", "%Al Madina%")
    .order("name", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (alMadina?.id) return String(alMadina.id);

  const { data } = await supabase
    .from("stores")
    .select("id")
    .order("name", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.id ? String(data.id) : null;
}

export async function listAdminInventory(storeId: string): Promise<{
  items: AdminInventoryRow[];
  skus: Array<{
    id: string;
    barcode: string;
    nameEn: string;
    brand: string;
    category: string;
    unitLabel: string;
    unitPriceAed: number;
    supplierId: string;
  }>;
  suppliers: Array<{ id: string; companyName: string }>;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const [{ data: invRows, error: invErr }, { data: skuRows, error: skuErr }, { data: supRows, error: supErr }] =
    await Promise.all([
      supabase
        .from("store_inventory")
        .select(
          "id, store_id, sku_id, current_stock_qty, avg_daily_sales_qty, skus(id, supplier_id, name_en, name_ar, brand, category, unit_label, base_unit_price_aed)"
        )
        .eq("store_id", storeId)
        .order("id", { ascending: true }),
      supabase
        .from("skus")
        .select(
          "id, supplier_id, name_en, name_ar, brand, category, unit_label, base_unit_price_aed"
        )
        .eq("active", true)
        .order("name_en", { ascending: true }),
      supabase
        .from("suppliers")
        .select("id, company_name")
        .order("company_name", { ascending: true }),
    ]);

  if (invErr) {
    console.error("[adminPortalService] store_inventory query failed:", invErr);
    throw invErr;
  }
  if (skuErr) {
    console.error("[adminPortalService] skus query failed:", skuErr);
    throw skuErr;
  }
  if (supErr) {
    console.error("[adminPortalService] suppliers query failed:", supErr);
    throw supErr;
  }

  const supplierNameById = new Map<string, string>(
    (supRows ?? []).map((s) => [String(s.id), String(s.company_name ?? "Supplier")])
  );

  const items: AdminInventoryRow[] = (invRows ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const skuRaw = Array.isArray(row.skus) ? row.skus[0] : row.skus;
    const sku = (skuRaw ?? {}) as Record<string, unknown>;
    const currentStockQty = Number(row.current_stock_qty ?? 0);
    const avgDailySalesQty = Number(row.avg_daily_sales_qty ?? 0);
    const daysRemaining =
      avgDailySalesQty > 0
        ? Number((currentStockQty / avgDailySalesQty).toFixed(1))
        : 99;
    const supplierId = sku.supplier_id ? String(sku.supplier_id) : null;

    return {
      id: String(row.id),
      storeId: String(row.store_id),
      skuId: String(row.sku_id),
      barcode: String(sku.barcode ?? ""),
      nameEn: String(sku.name_en ?? "Unknown SKU"),
      brand: String(sku.brand ?? ""),
      category: String(sku.category ?? "General"),
      unitLabel: String(sku.unit_label ?? "unit"),
      unitPriceAed: Number(sku.base_unit_price_aed ?? 0),
      currentStockQty,
      avgDailySalesQty,
      daysRemaining,
      isLowStock: avgDailySalesQty > 0 && daysRemaining < 4,
      supplierId,
      supplierName: supplierId
        ? supplierNameById.get(supplierId) ?? "Supplier"
        : "Supplier",
    };
  });

  const skus = (skuRows ?? []).map((s) => ({
    id: String(s.id),
    barcode: "",
    nameEn: String(s.name_en ?? ""),
    brand: String(s.brand ?? ""),
    category: String(s.category ?? "General"),
    unitLabel: String(s.unit_label ?? "unit"),
    unitPriceAed: Number(s.base_unit_price_aed ?? 0),
    supplierId: String(s.supplier_id ?? ""),
  }));

  const suppliers = (supRows ?? []).map((s) => ({
    id: String(s.id),
    companyName: String(s.company_name ?? ""),
  }));

  return { items, skus, suppliers };
}

export async function listAdminOffers(): Promise<AdminOfferRow[]> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { data, error } = await supabase
    .from("supplier_promotions")
    .select(
      "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, platform_commission_pct, budget_remaining_aed, pitch_hint_en, active, expires_at, suppliers(company_name), skus(id, name_en, brand, unit_label, base_unit_price_aed)"
    )
    .order("active", { ascending: false })
    .order("id", { ascending: true });

  if (error) throw error;

  return (data ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const supRaw = Array.isArray(row.suppliers)
      ? row.suppliers[0]
      : row.suppliers;
    const skuRaw = Array.isArray(row.skus) ? row.skus[0] : row.skus;
    const sup = (supRaw ?? {}) as Record<string, unknown>;
    const sku = (skuRaw ?? {}) as Record<string, unknown>;

    return {
      id: String(row.id),
      supplierId: String(row.supplier_id),
      supplierName: String(sup.company_name ?? "Supplier"),
      skuId: String(row.sku_id),
      skuName: String(sku.name_en ?? "SKU"),
      brand: String(sku.brand ?? ""),
      unitLabel: String(sku.unit_label ?? "unit"),
      unitPriceAed: Number(sku.base_unit_price_aed ?? 0),
      promoType: String(row.promo_type ?? PROMO_TYPES.VOLUME_TIER),
      triggerMinQty: Number(row.trigger_min_qty ?? 0),
      targetPromoQty: Number(row.target_promo_qty ?? 0),
      discountPct: Number(row.discount_pct ?? 0),
      platformCommissionPct: Number(row.platform_commission_pct ?? 0),
      budgetRemainingAed: Number(row.budget_remaining_aed ?? 0),
      pitchHintEn: String(row.pitch_hint_en ?? ""),
      active: Boolean(row.active),
      expiresAt: row.expires_at ? String(row.expires_at) : null,
    };
  });
}

export async function recordInventoryVersion(
  supabase: SupabaseClient,
  params: {
    storeId: string;
    source: VersionSource;
    changeSummary: string;
    createdBy: string;
  }
): Promise<boolean> {
  const { data: snapRows, error: snapErr } = await supabase
    .from("store_inventory")
    .select("id, store_id, sku_id, current_stock_qty, avg_daily_sales_qty")
    .eq("store_id", params.storeId)
    .order("id", { ascending: true });

  if (snapErr) throw snapErr;

  const { data: latest, error: verErr } = await supabase
    .from("inventory_versions")
    .select("version_number")
    .eq("store_id", params.storeId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (verErr) {
    if (isMissingTableError(verErr)) return false;
    throw verErr;
  }

  const nextVersion = Number(latest?.version_number ?? 0) + 1;
  const { error: insertErr } = await supabase.from("inventory_versions").insert({
    store_id: params.storeId,
    version_number: nextVersion,
    source: params.source,
    change_summary: params.changeSummary,
    snapshot_json: snapRows ?? [],
    created_by: params.createdBy,
  });

  if (insertErr) {
    if (isMissingTableError(insertErr)) return false;
    throw insertErr;
  }
  return true;
}

export async function recordPromotionVersion(
  supabase: SupabaseClient,
  params: {
    storeId?: string | null;
    supplierId?: string | null;
    source: VersionSource;
    changeSummary: string;
    createdBy: string;
  }
): Promise<boolean> {
  const { data: snapRows, error: snapErr } = await supabase
    .from("supplier_promotions")
    .select(
      "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, platform_commission_pct, budget_remaining_aed, pitch_hint_en, active, expires_at"
    )
    .order("id", { ascending: true });

  if (snapErr) throw snapErr;

  const { data: latest, error: verErr } = await supabase
    .from("promotion_versions")
    .select("version_number")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (verErr) {
    if (isMissingTableError(verErr)) return false;
    throw verErr;
  }

  const nextVersion = Number(latest?.version_number ?? 0) + 1;
  const { error: insertErr } = await supabase.from("promotion_versions").insert({
    store_id: params.storeId ?? null,
    supplier_id: params.supplierId ?? null,
    version_number: nextVersion,
    source: params.source,
    change_summary: params.changeSummary,
    snapshot_json: snapRows ?? [],
    created_by: params.createdBy,
  });

  if (insertErr) {
    if (isMissingTableError(insertErr)) return false;
    throw insertErr;
  }
  return true;
}

export async function listAdminVersions(params: {
  type?: "inventory" | "offers" | "all";
  storeId: string;
}): Promise<{ versions: AdminVersionRow[]; tablesReady: boolean }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const wantInv = !params.type || params.type === "all" || params.type === "inventory";
  const wantOffers = !params.type || params.type === "all" || params.type === "offers";

  const results: AdminVersionRow[] = [];
  let tablesReady = true;

  if (wantInv) {
    const { data, error } = await supabase
      .from("inventory_versions")
      .select("*")
      .eq("store_id", params.storeId)
      .order("version_number", { ascending: false })
      .limit(30);

    if (error) {
      if (isMissingTableError(error)) {
        tablesReady = false;
      } else {
        throw error;
      }
    } else {
      for (const r of data ?? []) {
        results.push({
          id: String(r.id),
          entityType: "inventory",
          storeId: r.store_id ? String(r.store_id) : null,
          supplierId: null,
          versionNumber: Number(r.version_number ?? 1),
          source: (r.source as VersionSource) ?? "manual",
          changeSummary: String(r.change_summary ?? ""),
          snapshotJson: Array.isArray(r.snapshot_json) ? r.snapshot_json : [],
          createdBy: String(r.created_by ?? "system"),
          createdAt: String(r.created_at),
        });
      }
    }
  }

  if (wantOffers) {
    const { data, error } = await supabase
      .from("promotion_versions")
      .select("*")
      .order("version_number", { ascending: false })
      .limit(30);

    if (error) {
      if (isMissingTableError(error)) {
        tablesReady = false;
      } else {
        throw error;
      }
    } else {
      for (const r of data ?? []) {
        results.push({
          id: String(r.id),
          entityType: "offers",
          storeId: r.store_id ? String(r.store_id) : null,
          supplierId: r.supplier_id ? String(r.supplier_id) : null,
          versionNumber: Number(r.version_number ?? 1),
          source: (r.source as VersionSource) ?? "manual",
          changeSummary: String(r.change_summary ?? ""),
          snapshotJson: Array.isArray(r.snapshot_json) ? r.snapshot_json : [],
          createdBy: String(r.created_by ?? "system"),
          createdAt: String(r.created_at),
        });
      }
    }
  }

  results.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return { versions: results, tablesReady };
}

export function escapeCsvCell(value: unknown): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function parseCsvText(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let current: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      current.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      current.push(cell.trim());
      if (current.some((c) => c.length > 0)) {
        rows.push(current);
      }
      current = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || current.length > 0) {
    current.push(cell.trim());
    if (current.some((c) => c.length > 0)) {
      rows.push(current);
    }
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.toLowerCase().trim());

  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? "";
    });
    return obj;
  });
}
