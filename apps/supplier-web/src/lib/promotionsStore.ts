import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CreatePromotionInput,
  PROMO_TYPES,
  PromoType,
  SEED_SKUS,
  SEED_SUPPLIERS,
  SkuItem,
  VolumeTierPromotion,
  findSkuByCode,
} from "./catalog";
import { getSupabaseAdminClient } from "./supabaseAdmin";

export type StorageMode = "supabase" | "memory";

interface SupabaseSupplierRow {
  id: string;
  company_name: string;
}

interface SupabaseSkuRow {
  id: string;
  supplier_id: string;
  barcode: string | null;
  name_en: string;
  name_ar: string;
  brand: string;
  category: string;
  unit_label: string;
  base_unit_price_aed: number | string;
  vat_rate: number | string;
  active: boolean;
}

interface SupabasePromoJoinedRow {
  id: string;
  supplier_id: string;
  sku_id: string;
  promo_type: string;
  trigger_min_qty: number | string;
  target_promo_qty: number | string;
  discount_pct: number | string;
  pitch_hint_en: string | null;
  active: boolean;
  expires_at: string | null;
  suppliers: { company_name: string } | Array<{ company_name: string }> | null;
  skus:
    | {
        id: string;
        barcode: string | null;
        name_en: string;
        brand: string;
        unit_label: string;
        base_unit_price_aed: number | string;
      }
    | Array<{
        id: string;
        barcode: string | null;
        name_en: string;
        brand: string;
        unit_label: string;
        base_unit_price_aed: number | string;
      }>
    | null;
}

const INITIAL_PROMOTIONS: VolumeTierPromotion[] = [
  {
    id: "11111111-1111-4111-8111-111111111001",
    supplierName: "Al Khaleej Foods Distribution LLC",
    targetSkuCode: "SUGAR-1KG",
    targetSkuName: "Fine White Sugar 1kg",
    unitLabel: "kg",
    unitPriceAed: 4.5,
    triggerQty: 80,
    promoQty: 100,
    discountPct: 8,
    promoHeadline: "Step up 80 -> 100 kg Sugar for 8% supplier-funded rebate",
    isActive: true,
    createdAt: "2026-12-01T09:00:00.000Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111002",
    supplierName: "Emirates Edible Oils Co.",
    targetSkuCode: "OIL-1.5L",
    targetSkuName: "Pure Sunflower Oil 1.5L",
    promoType: PROMO_TYPES.VOLUME_TIER,
    unitLabel: "bottle",
    unitPriceAed: 16.5,
    triggerQty: 30,
    promoQty: 50,
    discountPct: 10,
    promoHeadline: "Upgrade 30 -> 50 bottles Sunflower Oil to unlock 10% off",
    isActive: true,
    createdAt: "2026-12-04T10:30:00.000Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111003",
    supplierName: "Gulf Harvest Trading LLC",
    targetSkuCode: "KARAK-500G",
    targetSkuName: "Zafran Cardamom Karak Mix 500g",
    promoType: PROMO_TYPES.NEW_BRAND_BONUS,
    unitLabel: "pack",
    unitPriceAed: 18.0,
    triggerQty: 1,
    promoQty: 10,
    discountPct: 15,
    promoHeadline:
      "New Brand Cross-Sell: Add 10 packs Al Majlis Zafran Karak Mix for 15% launch bonus",
    isActive: true,
    createdAt: "2026-12-06T11:00:00.000Z",
  },
];

const globalForPromos = globalThis as unknown as {
  __gccGroceryPromotions?: VolumeTierPromotion[];
  __gccSeedPromise?: Promise<void> | null;
  __gccSeedVersion?: number;
};

const CURRENT_SEED_VERSION = 2;

function getMemoryStore(): VolumeTierPromotion[] {
  if (!globalForPromos.__gccGroceryPromotions) {
    globalForPromos.__gccGroceryPromotions = [...INITIAL_PROMOTIONS];
  }
  return globalForPromos.__gccGroceryPromotions;
}

function unwrapSingle<T>(val: T | T[] | null): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function resolveCatalogCode(
  barcode: string | null | undefined,
  nameEn: string | undefined,
  skuId: string
): string {
  const byBarcode = barcode
    ? SEED_SKUS.find((s) => s.barcode === barcode)
    : undefined;
  if (byBarcode) return byBarcode.skuCode;

  const byName = nameEn ? SEED_SKUS.find((s) => s.name === nameEn) : undefined;
  if (byName) return byName.skuCode;

  return barcode || skuId;
}

function mapJoinedPromoRow(row: SupabasePromoJoinedRow): VolumeTierPromotion {
  const supplier = unwrapSingle(row.suppliers);
  const skuRow = unwrapSingle(row.skus);
  const fallbackSku = SEED_SKUS[0];

  const triggerQty = Number(row.trigger_min_qty);
  const promoQty = Number(row.target_promo_qty);
  const discountPct = Number(row.discount_pct);
  const unitLabel = skuRow?.unit_label ?? fallbackSku.unitLabel;
  const unitPriceAed = skuRow
    ? Number(skuRow.base_unit_price_aed)
    : fallbackSku.unitPriceAed;
  const targetSkuCode = resolveCatalogCode(
    skuRow?.barcode,
    skuRow?.name_en,
    row.sku_id
  );

  return {
    id: row.id,
    supplierName: supplier?.company_name ?? "UAE FMCG Supplier",
    targetSkuCode,
    targetSkuId: row.sku_id,
    targetSkuName: skuRow?.name_en ?? fallbackSku.name,
    promoType:
      row.promo_type === PROMO_TYPES.NEW_BRAND_BONUS
        ? PROMO_TYPES.NEW_BRAND_BONUS
        : PROMO_TYPES.VOLUME_TIER,
    unitLabel,
    unitPriceAed,
    triggerQty,
    promoQty,
    discountPct,
    promoHeadline:
      row.pitch_hint_en ??
      `Order ${promoQty} ${unitLabel} instead of ${triggerQty} for ${discountPct}% off`,
    isActive: Boolean(row.active),
    createdAt: row.expires_at ?? "",
  };
}

async function seedInitialSupabaseData(supabase: SupabaseClient): Promise<void> {
  // 1. Ensure suppliers exist idempotently (upsert with ignoreDuplicates)
  const { data: existingSuppliers, error: supErr } = await supabase
    .from("suppliers")
    .select("id, company_name");
  if (supErr) throw supErr;

  let suppliersList = (existingSuppliers ?? []) as SupabaseSupplierRow[];
  const existingNames = new Set(
    suppliersList.map((s) => s.company_name.trim().toLowerCase())
  );
  const missingSuppliers = SEED_SUPPLIERS.filter(
    (s) => !existingNames.has(s.company_name.trim().toLowerCase())
  );

  if (missingSuppliers.length > 0) {
    const { error: upsertSupErr } = await supabase
      .from("suppliers")
      .upsert(missingSuppliers, {
        onConflict: "id",
        ignoreDuplicates: true,
      });
    if (upsertSupErr) throw upsertSupErr;

    const { data: refreshedSuppliers, error: refreshSupErr } = await supabase
      .from("suppliers")
      .select("id, company_name");
    if (refreshSupErr) throw refreshSupErr;
    suppliersList = (refreshedSuppliers ?? []) as SupabaseSupplierRow[];
  }

  const supplierIdByName = new Map(
    suppliersList.map((s) => [s.company_name.trim().toLowerCase(), s.id])
  );
  const defaultSupplierId = suppliersList[0]?.id;
  if (!defaultSupplierId) {
    throw new Error("Failed to seed or load suppliers from Supabase.");
  }

  // 2. Upsert SKUs idempotently on unique `barcode`
  const skuUpserts = SEED_SKUS.map((sku) => ({
    supplier_id:
      supplierIdByName.get(sku.defaultSupplierName.toLowerCase()) ??
      defaultSupplierId,
    barcode: sku.barcode,
    name_en: sku.name,
    name_ar: sku.nameAr,
    brand: sku.brand,
    category: sku.category,
    unit_label: sku.unitLabel,
    base_unit_price_aed: sku.unitPriceAed,
    vat_rate: 0.05,
    is_new_launch: Boolean(sku.isNewLaunch),
    active: true,
  }));

  const { error: upsertSkuErr } = await supabase.from("skus").upsert(skuUpserts, {
    onConflict: "barcode",
    ignoreDuplicates: true,
  });
  if (upsertSkuErr) throw upsertSkuErr;

  const { data: allSkus, error: skuErr } = await supabase.from("skus").select("*");
  if (skuErr) throw skuErr;
  const skusList = (allSkus ?? []) as SupabaseSkuRow[];

  // 3. Upsert initial supplier_promotions idempotently using uppercase promo_type
  const promoUpserts = INITIAL_PROMOTIONS.map((promo) => {
    const seedSku = findSkuByCode(promo.targetSkuCode);
    const matchedSku = skusList.find(
      (row) =>
        (seedSku?.barcode && row.barcode === seedSku.barcode) ||
        row.name_en === promo.targetSkuName
    );
    if (!matchedSku) return null;

    const supplierId =
      supplierIdByName.get(promo.supplierName.toLowerCase()) ??
      matchedSku.supplier_id;

    return {
      id: promo.id,
      supplier_id: supplierId,
      sku_id: matchedSku.id,
      promo_type: (promo.promoType ?? PROMO_TYPES.VOLUME_TIER) as PromoType,
      trigger_min_qty: promo.triggerQty,
      target_promo_qty: promo.promoQty,
      discount_pct: promo.discountPct,
      bonus_free_units: 0,
      platform_commission_pct: 2.5,
      budget_remaining_aed: 5000,
      pitch_hint_en: promo.promoHeadline,
      active: promo.isActive,
    };
  }).filter((row): row is NonNullable<typeof row> => row !== null);

  if (promoUpserts.length > 0) {
    const { error: upsertPromoErr } = await supabase
      .from("supplier_promotions")
      .upsert(promoUpserts, {
        onConflict: "id",
        ignoreDuplicates: true,
      });
    if (upsertPromoErr) throw upsertPromoErr;
  }
}

export async function ensureSupabaseSeeded(supabase: SupabaseClient): Promise<void> {
  if (
    !globalForPromos.__gccSeedPromise ||
    globalForPromos.__gccSeedVersion !== CURRENT_SEED_VERSION
  ) {
    globalForPromos.__gccSeedVersion = CURRENT_SEED_VERSION;
    globalForPromos.__gccSeedPromise = seedInitialSupabaseData(supabase).catch(
      (err) => {
        globalForPromos.__gccSeedPromise = null;
        throw err;
      }
    );
  }
  await globalForPromos.__gccSeedPromise;
}

function mapSupabaseSkuRow(row: SupabaseSkuRow): SkuItem {
  const seedMatch = SEED_SKUS.find(
    (s) => (row.barcode && s.barcode === row.barcode) || s.name === row.name_en
  );
  return {
    id: row.id,
    skuCode: seedMatch?.skuCode ?? row.barcode ?? row.id,
    barcode: row.barcode ?? seedMatch?.barcode ?? "",
    name: row.name_en,
    nameAr: row.name_ar,
    brand: row.brand,
    defaultSupplierName: seedMatch?.defaultSupplierName ?? row.brand,
    unitLabel: row.unit_label,
    category: row.category,
    unitPriceAed: Number(row.base_unit_price_aed),
  };
}

export async function listSkus(): Promise<{
  skus: SkuItem[];
  storageMode: StorageMode;
}> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    try {
      await ensureSupabaseSeeded(supabase);
      const { data, error } = await supabase
        .from("skus")
        .select("*")
        .eq("active", true)
        .order("name_en", { ascending: true });

      if (!error && data && data.length > 0) {
        return {
          skus: (data as SupabaseSkuRow[]).map(mapSupabaseSkuRow),
          storageMode: "supabase",
        };
      }
      if (error) {
        console.error("[promotionsStore] Supabase skus query error:", error);
      }
    } catch (err) {
      console.error("[promotionsStore] Supabase skus fallback:", err);
    }
  }

  return { skus: SEED_SKUS, storageMode: "memory" };
}

export async function listVolumePromotions(): Promise<{
  promotions: VolumeTierPromotion[];
  skus: SkuItem[];
  storageMode: StorageMode;
  storageError?: string;
}> {
  let storageError: string | undefined;
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    try {
      await ensureSupabaseSeeded(supabase);

      const [{ data: promoData, error: promoErr }, { data: skuData, error: skuErr }] =
        await Promise.all([
          supabase
            .from("supplier_promotions")
            .select(
              "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, pitch_hint_en, active, expires_at, suppliers(company_name), skus(id, barcode, name_en, brand, unit_label, base_unit_price_aed)"
            ),
          supabase
            .from("skus")
            .select("*")
            .eq("active", true)
            .order("name_en", { ascending: true }),
        ]);

      if (!promoErr && promoData) {
        const promotions = (promoData as unknown as SupabasePromoJoinedRow[])
          .map(mapJoinedPromoRow)
          .reverse();
        const skus =
          !skuErr && skuData && skuData.length > 0
            ? (skuData as SupabaseSkuRow[]).map(mapSupabaseSkuRow)
            : SEED_SKUS;

        return {
          promotions,
          skus,
          storageMode: "supabase",
        };
      }

      if (promoErr) {
        storageError = promoErr.message;
        console.error(
          "[promotionsStore] Supabase supplier_promotions query error:",
          promoErr
        );
      }
    } catch (err) {
      storageError =
        err instanceof Error
          ? `${err.message}${err.cause ? ` (${String(err.cause)})` : ""}`
          : typeof err === "object" && err !== null
          ? JSON.stringify(err)
          : String(err);
      console.error("[promotionsStore] Supabase list fallback:", err);
    }
  } else {
    storageError = "Missing or placeholder SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY";
  }

  return {
    promotions: [...getMemoryStore()].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    ),
    skus: SEED_SKUS,
    storageMode: "memory",
    storageError,
  };
}

async function resolveOrCreateSupplierId(
  supabase: SupabaseClient,
  supplierName: string
): Promise<string> {
  const trimmed = supplierName.trim();
  const { data: existing, error } = await supabase
    .from("suppliers")
    .select("id, company_name")
    .ilike("company_name", trimmed)
    .limit(1);

  if (!error && existing && existing.length > 0) {
    return (existing[0] as SupabaseSupplierRow).id;
  }

  const { data: created, error: createErr } = await supabase
    .from("suppliers")
    .insert({
      company_name: trimmed,
      contact_phone: "+971500000000",
      wallet_balance_aed: 10000,
    })
    .select("id")
    .single();

  if (createErr || !created) {
    throw createErr ?? new Error("Unable to create supplier record.");
  }

  return String(created.id);
}

async function resolveSkuRow(
  supabase: SupabaseClient,
  targetSkuCode: string
): Promise<SupabaseSkuRow | null> {
  const { data: allSkus, error } = await supabase.from("skus").select("*");
  if (error || !allSkus) {
    return null;
  }

  const rows = allSkus as SupabaseSkuRow[];
  const seedMatch = findSkuByCode(targetSkuCode);

  return (
    rows.find(
      (r) =>
        r.id === targetSkuCode ||
        (r.barcode && r.barcode === targetSkuCode) ||
        (seedMatch &&
          ((r.barcode && r.barcode === seedMatch.barcode) ||
            r.name_en === seedMatch.name))
    ) ?? null
  );
}

export async function createVolumePromotion(
  input: CreatePromotionInput
): Promise<{ promotion: VolumeTierPromotion; storageMode: StorageMode }> {
  const fallbackSku = findSkuByCode(input.targetSkuCode);

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    try {
      await ensureSupabaseSeeded(supabase);

      const skuRow = await resolveSkuRow(supabase, input.targetSkuCode);
      if (!skuRow) {
        throw new Error(`Target SKU not found in Supabase: ${input.targetSkuCode}`);
      }

      const supplierId = await resolveOrCreateSupplierId(
        supabase,
        input.supplierName
      );
      const headline =
        input.promoHeadline?.trim() ||
        `Step up ${input.triggerQty} -> ${input.promoQty} ${skuRow.unit_label} ${skuRow.name_en} for ${input.discountPct}% off`;

      const { data, error } = await supabase
        .from("supplier_promotions")
        .insert({
          supplier_id: supplierId,
          sku_id: skuRow.id,
          promo_type: PROMO_TYPES.VOLUME_TIER,
          trigger_min_qty: input.triggerQty,
          target_promo_qty: input.promoQty,
          discount_pct: input.discountPct,
          bonus_free_units: 0,
          platform_commission_pct: 2.5,
          budget_remaining_aed: 5000,
          pitch_hint_en: headline,
          active: true,
        })
        .select(
          "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, pitch_hint_en, active, expires_at, suppliers(company_name), skus(id, barcode, name_en, brand, unit_label, base_unit_price_aed)"
        )
        .single();

      if (!error && data) {
        return {
          promotion: mapJoinedPromoRow(
            data as unknown as SupabasePromoJoinedRow
          ),
          storageMode: "supabase",
        };
      }
      if (error) {
        console.error("[promotionsStore] Supabase insert error:", error);
      }
    } catch (err) {
      console.error("[promotionsStore] Supabase create fallback:", err);
    }
  }

  if (!fallbackSku) {
    throw new Error(`Unknown target SKU: ${input.targetSkuCode}`);
  }

  const headline =
    input.promoHeadline?.trim() ||
    `Step up ${input.triggerQty} -> ${input.promoQty} ${fallbackSku.unitLabel} ${fallbackSku.name} for ${input.discountPct}% off`;

  const created: VolumeTierPromotion = {
    id: `promo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    supplierName: input.supplierName.trim(),
    targetSkuCode: fallbackSku.skuCode,
    targetSkuName: fallbackSku.name,
    unitLabel: fallbackSku.unitLabel,
    unitPriceAed: fallbackSku.unitPriceAed,
    triggerQty: input.triggerQty,
    promoQty: input.promoQty,
    discountPct: input.discountPct,
    promoHeadline: headline,
    isActive: true,
    createdAt: new Date().toISOString(),
  };

  getMemoryStore().unshift(created);
  return { promotion: created, storageMode: "memory" };
}

export async function togglePromotionStatus(
  id: string,
  isActive: boolean
): Promise<{ promotion: VolumeTierPromotion | null; storageMode: StorageMode }> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("supplier_promotions")
        .update({ active: isActive })
        .eq("id", id)
        .select(
          "id, supplier_id, sku_id, promo_type, trigger_min_qty, target_promo_qty, discount_pct, pitch_hint_en, active, expires_at, suppliers(company_name), skus(id, barcode, name_en, brand, unit_label, base_unit_price_aed)"
        )
        .single();

      if (!error && data) {
        return {
          promotion: mapJoinedPromoRow(
            data as unknown as SupabasePromoJoinedRow
          ),
          storageMode: "supabase",
        };
      }
      if (error) {
        console.error("[promotionsStore] Supabase update error:", error);
      }
    } catch (err) {
      console.error("[promotionsStore] Supabase toggle fallback:", err);
    }
  }

  const store = getMemoryStore();
  const target = store.find((item) => item.id === id);
  if (!target) {
    return { promotion: null, storageMode: "memory" };
  }
  target.isActive = isActive;
  return { promotion: target, storageMode: "memory" };
}
