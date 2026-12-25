import { getSupabaseAdminClient } from "./supabaseAdmin";

export type WishlistStatus =
  | "open"
  | "back_in_stock"
  | "notified"
  | "ordered"
  | "cancelled";

export type NotifyChannel = "call" | "whatsapp" | "both";

export interface StoreWishlistItem {
  id: string;
  storeId: string;
  storeName: string;
  emirate: string;
  storePhone: string;
  supplierId: string | null;
  skuId: string | null;
  requestedItemName: string;
  requestedQty: number;
  unit: string;
  notes: string | null;
  notifyChannel: NotifyChannel;
  status: WishlistStatus;
  createdAt: string;
  notifiedAt: string | null;
}

export interface SupplierWishlistDemandGroup {
  groupKey: string;
  skuId: string | null;
  supplierId: string | null;
  requestedItemName: string;
  totalRequestedQty: number;
  unit: string;
  waitingStoresCount: number;
  notifyChannels: NotifyChannel[];
  wishlistIds: string[];
  hasBackInStock: boolean;
  items: StoreWishlistItem[];
}

function isMissingWishlistTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const rec = error as { code?: string; message?: string };
  return (
    rec.code === "PGRST205" ||
    rec.code === "42P01" ||
    Boolean(rec.message?.includes("store_wishlist"))
  );
}

function unwrapSingle<T>(val: T | T[] | null): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function mapWishlistRow(raw: Record<string, unknown>): StoreWishlistItem {
  const storeObj = unwrapSingle(
    raw.stores as
      | Record<string, unknown>
      | Array<Record<string, unknown>>
      | null
  );
  const channelRaw = String(raw.notify_channel ?? "both");
  const notifyChannel: NotifyChannel =
    channelRaw === "call" || channelRaw === "whatsapp" ? channelRaw : "both";
  const statusRaw = String(raw.status ?? "open");
  const status: WishlistStatus =
    statusRaw === "back_in_stock" ||
    statusRaw === "notified" ||
    statusRaw === "ordered" ||
    statusRaw === "cancelled"
      ? statusRaw
      : "open";

  return {
    id: String(raw.id),
    storeId: String(raw.store_id),
    storeName: String(storeObj?.name ?? "Baqala Store"),
    emirate: String(storeObj?.emirate ?? "Dubai"),
    storePhone: String(storeObj?.phone_e164 ?? ""),
    supplierId: raw.supplier_id ? String(raw.supplier_id) : null,
    skuId: raw.sku_id ? String(raw.sku_id) : null,
    requestedItemName: String(raw.requested_item_name),
    requestedQty: Number(raw.requested_qty ?? 0),
    unit: String(raw.unit ?? "units"),
    notes: raw.notes ? String(raw.notes) : null,
    notifyChannel,
    status,
    createdAt: String(raw.created_at ?? ""),
    notifiedAt: raw.notified_at ? String(raw.notified_at) : null,
  };
}

export async function listStoreWishlist(storeId: string): Promise<{
  items: StoreWishlistItem[];
  tableReady: boolean;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { items: [], tableReady: false };

  const { data, error } = await supabase
    .from("store_wishlist")
    .select(
      "id, store_id, supplier_id, sku_id, requested_item_name, requested_qty, unit, notes, notify_channel, status, created_at, notified_at, stores(name, emirate, phone_e164)"
    )
    .eq("store_id", storeId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingWishlistTableError(error)) {
      return { items: [], tableReady: false };
    }
    throw error;
  }

  return {
    items: (data ?? []).map((r) => mapWishlistRow(r as Record<string, unknown>)),
    tableReady: true,
  };
}

export async function createWishlistItem(params: {
  storeId: string;
  requestedItemName: string;
  requestedQty: number;
  unit?: string;
  skuId?: string | null;
  supplierId?: string | null;
  notes?: string | null;
  notifyChannel?: NotifyChannel;
}): Promise<StoreWishlistItem> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const itemName = params.requestedItemName.trim();
  const qty = Number(params.requestedQty);
  if (!itemName) {
    throw new Error("requestedItemName is required.");
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("requestedQty must be a positive number.");
  }

  let resolvedSkuId = params.skuId ?? null;
  let resolvedSupplierId = params.supplierId ?? null;

  // Attempt to match an existing SKU in catalog if skuId/supplierId not explicitly supplied
  if (!resolvedSkuId) {
    const { data: matchedSku } = await supabase
      .from("skus")
      .select("id, supplier_id")
      .ilike("name_en", `%${itemName}%`)
      .limit(1)
      .maybeSingle();

    if (matchedSku) {
      resolvedSkuId = String(matchedSku.id);
      if (!resolvedSupplierId) {
        resolvedSupplierId = String(matchedSku.supplier_id);
      }
    }
  } else if (!resolvedSupplierId) {
    const { data: skuRow } = await supabase
      .from("skus")
      .select("supplier_id")
      .eq("id", resolvedSkuId)
      .maybeSingle();
    if (skuRow?.supplier_id) {
      resolvedSupplierId = String(skuRow.supplier_id);
    }
  }

  const notifyChannel: NotifyChannel =
    params.notifyChannel === "call" || params.notifyChannel === "whatsapp"
      ? params.notifyChannel
      : "both";

  const { data, error } = await supabase
    .from("store_wishlist")
    .insert({
      store_id: params.storeId,
      supplier_id: resolvedSupplierId,
      sku_id: resolvedSkuId,
      requested_item_name: itemName,
      requested_qty: qty,
      unit: (params.unit || "units").trim(),
      notes: params.notes?.trim() || null,
      notify_channel: notifyChannel,
      status: "open",
    })
    .select(
      "id, store_id, supplier_id, sku_id, requested_item_name, requested_qty, unit, notes, notify_channel, status, created_at, notified_at, stores(name, emirate, phone_e164)"
    )
    .single();

  if (error || !data) {
    throw error ?? new Error("Failed to create wishlist item.");
  }

  return mapWishlistRow(data as Record<string, unknown>);
}

export async function updateWishlistStatus(params: {
  id: string;
  status: WishlistStatus;
  scopedStoreId?: string | null;
}): Promise<StoreWishlistItem> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const patch: Record<string, unknown> = {
    status: params.status,
  };
  if (params.status === "back_in_stock" || params.status === "notified") {
    patch.notified_at = new Date().toISOString();
  }

  let query = supabase
    .from("store_wishlist")
    .update(patch)
    .eq("id", params.id);

  if (params.scopedStoreId) {
    query = query.eq("store_id", params.scopedStoreId);
  }

  const { data, error } = await query
    .select(
      "id, store_id, supplier_id, sku_id, requested_item_name, requested_qty, unit, notes, notify_channel, status, created_at, notified_at, stores(name, emirate, phone_e164)"
    )
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error("Wishlist item not found or access denied.");
  }

  return mapWishlistRow(data as Record<string, unknown>);
}

export async function listSupplierWishlistDemand(supplierId: string): Promise<{
  groups: SupplierWishlistDemandGroup[];
  totalWaitingStores: number;
  tableReady: boolean;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return { groups: [], totalWaitingStores: 0, tableReady: false };
  }

  const { data, error } = await supabase
    .from("store_wishlist")
    .select(
      "id, store_id, supplier_id, sku_id, requested_item_name, requested_qty, unit, notes, notify_channel, status, created_at, notified_at, stores(name, emirate, phone_e164)"
    )
    .or(`supplier_id.eq.${supplierId},supplier_id.is.null`)
    .in("status", ["open", "back_in_stock"])
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingWishlistTableError(error)) {
      return { groups: [], totalWaitingStores: 0, tableReady: false };
    }
    throw error;
  }

  const rows = (data ?? []).map((r) =>
    mapWishlistRow(r as Record<string, unknown>)
  );

  const grouped = new Map<string, SupplierWishlistDemandGroup>();
  const uniqueStoreIds = new Set<string>();

  for (const row of rows) {
    uniqueStoreIds.add(row.storeId);
    const key = row.skuId
      ? `sku:${row.skuId}`
      : `name:${row.requestedItemName.toLowerCase()}::${row.unit.toLowerCase()}`;

    const existing = grouped.get(key) ?? {
      groupKey: key,
      skuId: row.skuId,
      supplierId: row.supplierId,
      requestedItemName: row.requestedItemName,
      totalRequestedQty: 0,
      unit: row.unit,
      waitingStoresCount: 0,
      notifyChannels: [],
      wishlistIds: [],
      hasBackInStock: false,
      items: [],
    };

    existing.totalRequestedQty += row.requestedQty;
    existing.wishlistIds.push(row.id);
    existing.items.push(row);
    if (!existing.notifyChannels.includes(row.notifyChannel)) {
      existing.notifyChannels.push(row.notifyChannel);
    }
    if (row.status === "back_in_stock") {
      existing.hasBackInStock = true;
    }
    existing.waitingStoresCount = new Set(
      existing.items.map((i) => i.storeId)
    ).size;

    grouped.set(key, existing);
  }

  const groups = Array.from(grouped.values()).sort(
    (a, b) => b.totalRequestedQty - a.totalRequestedQty
  );

  return {
    groups,
    totalWaitingStores: uniqueStoreIds.size,
    tableReady: true,
  };
}

/**
 * Automatically checks open `store_wishlist` rows matching `skuId` when
 * supplier warehouse stock increases and flags rows where `newStockQty >= requested_qty`.
 */
export async function detectAndFlagBackInStockWishlists(params: {
  skuId: string;
  newStockQty: number;
  supplierId: string;
}): Promise<number> {
  const supabase = getSupabaseAdminClient();
  if (!supabase || params.newStockQty <= 0) return 0;

  const { data: openRows, error } = await supabase
    .from("store_wishlist")
    .select(
      "id, store_id, requested_item_name, requested_qty, unit, notify_channel, stores(name, phone_e164)"
    )
    .eq("sku_id", params.skuId)
    .eq("status", "open")
    .lte("requested_qty", params.newStockQty);

  if (error) {
    if (isMissingWishlistTableError(error)) return 0;
    console.warn("[wishlist] Restock detection query error:", error);
    return 0;
  }

  const matching = (openRows ?? []) as Array<Record<string, unknown>>;
  if (matching.length === 0) return 0;

  const nowIso = new Date().toISOString();
  const ids = matching.map((r) => String(r.id));

  const { error: updErr } = await supabase
    .from("store_wishlist")
    .update({
      status: "back_in_stock",
      notified_at: nowIso,
      supplier_id: params.supplierId,
    })
    .in("id", ids);

  if (updErr) {
    console.warn("[wishlist] Restock detection update error:", updErr);
    return 0;
  }

  for (const row of matching) {
    const store = unwrapSingle(
      row.stores as
        | { name?: string; phone_e164?: string }
        | Array<{ name?: string; phone_e164?: string }>
        | null
    );
    console.log(
      `[wishlist-restock-webhook] Auto-flagged back_in_stock for wishlist=${String(
        row.id
      )} store="${store?.name ?? row.store_id}" phone=${
        store?.phone_e164 ?? "n/a"
      } channel=${String(row.notify_channel)} item="${String(
        row.requested_item_name
      )}" qty=${String(row.requested_qty)} ${String(row.unit)}`
    );
  }

  return matching.length;
}

export async function markWishlistBackInStockAndNotify(params: {
  wishlistIds: string[];
  supplierId: string;
}): Promise<{ updatedCount: number; notifications: Array<Record<string, unknown>> }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase || params.wishlistIds.length === 0) {
    return { updatedCount: 0, notifications: [] };
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("store_wishlist")
    .update({
      status: "back_in_stock",
      notified_at: nowIso,
      supplier_id: params.supplierId,
    })
    .in("id", params.wishlistIds)
    .or(`supplier_id.eq.${params.supplierId},supplier_id.is.null`)
    .select(
      "id, store_id, requested_item_name, requested_qty, unit, notify_channel, status, notified_at, stores(name, phone_e164)"
    );

  if (error) {
    throw error;
  }

  const updated = (data ?? []) as Array<Record<string, unknown>>;
  const notifications = updated.map((row) => {
    const store = unwrapSingle(
      row.stores as
        | { name?: string; phone_e164?: string }
        | Array<{ name?: string; phone_e164?: string }>
        | null
    );
    const payload = {
      wishlistId: String(row.id),
      storeId: String(row.store_id),
      storeName: store?.name ?? "Baqala Store",
      phoneE164: store?.phone_e164 ?? "",
      notifyChannel: String(row.notify_channel ?? "both"),
      itemName: String(row.requested_item_name),
      requestedQty: Number(row.requested_qty),
      unit: String(row.unit),
      dispatchedAt: nowIso,
    };
    console.log("[wishlist-notify-dispatch]", JSON.stringify(payload));
    return payload;
  });

  return {
    updatedCount: updated.length,
    notifications,
  };
}
