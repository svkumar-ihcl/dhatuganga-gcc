import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import {
  listAdminInventory,
  listAdminOffers,
  listAdminVersions,
} from "@/lib/adminPortalService";
import { aedToFils, filsToAed } from "@/lib/pricing";
import {
  getSmartStockInsights,
  listUserFeedback,
} from "@/lib/insightsService";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { listStoreWishlist } from "@/lib/wishlistService";
import {
  StoreAdminClient,
  type AdminOrderRow,
} from "@/components/StoreAdminClient";

export const dynamic = "force-dynamic";

function isTodayInGst(isoDate: string): boolean {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date(isoDate)) === formatter.format(new Date());
}

export default async function StoreAdminPage({
  searchParams,
}: {
  searchParams?: { storeId?: string };
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/?next=/admin");
  }

  const supabase = getSupabaseAdminClient();
  let targetStoreId =
    session.role === "superadmin" && searchParams?.storeId
      ? searchParams.storeId
      : session.storeId;

  if (!targetStoreId && supabase) {
    const { data: alMadina, error: fallbackErr } = await supabase
      .from("stores")
      .select("id")
      .ilike("name", "%Al Madina%")
      .order("name", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (fallbackErr) {
      console.error("[admin/page] Store fallback lookup error:", fallbackErr);
    }

    if (alMadina?.id) {
      targetStoreId = String(alMadina.id);
    } else {
      const { data: firstStore, error: firstErr } = await supabase
        .from("stores")
        .select("id")
        .order("name", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (firstErr) {
        console.error("[admin/page] First store lookup error:", firstErr);
      }
      targetStoreId = firstStore?.id ? String(firstStore.id) : null;
    }
  }

  let storeName = "Al Madina Mini Mart - Deira";
  let storeMeta = "Dubai • UAE";
  let orders: AdminOrderRow[] = [];
  let allStores: Array<{ id: string; name: string; emirate: string }> = [];

  if (supabase) {
    const { data: storesList } = await supabase
      .from("stores")
      .select("id, name, emirate")
      .order("name", { ascending: true });
    allStores = (storesList ?? []).map((s) => ({
      id: String(s.id),
      name: String(s.name),
      emirate: String(s.emirate ?? "Dubai"),
    }));
  }

  if (supabase && targetStoreId) {
    const [{ data: store }, { data: orderRows }] = await Promise.all([
      supabase
        .from("stores")
        .select("id, name, owner_name, emirate, area, phone_e164")
        .eq("id", targetStoreId)
        .maybeSingle(),
      supabase
        .from("orders")
        .select(
          "id, store_order_number, store_id, source_channel, status, fulfillment_status, customer_name, customer_phone, subtotal_aed, discount_aed, vat_aed, total_aed, created_at, order_items(id, sku_id, qty, unit_price_aed, discount_aed, line_total_aed, skus(name_en, brand, unit_label))"
        )
        .eq("store_id", targetStoreId)
        .order("store_order_number", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    if (store) {
      storeName = String(store.name);
      storeMeta = `${String(store.area ?? "")}, ${String(store.emirate)} • ${String(
        store.phone_e164
      )}`;
    }
    orders = (orderRows ?? []) as unknown as AdminOrderRow[];
  }

  let revenueExclVatFils = 0;
  let revenueInclVatFils = 0;
  let activeTodayCount = 0;
  let pendingFulfillmentCount = 0;

  for (const o of orders) {
    const subtotalFils = aedToFils(Number(o.subtotal_aed ?? 0));
    const discountFils = aedToFils(Number(o.discount_aed ?? 0));
    const totalFils = aedToFils(Number(o.total_aed ?? 0));
    revenueExclVatFils += subtotalFils - discountFils;
    revenueInclVatFils += totalFils;

    if (o.created_at && isTodayInGst(String(o.created_at))) {
      activeTodayCount++;
    }
    if (String(o.fulfillment_status ?? "confirmed") !== "delivered") {
      pendingFulfillmentCount++;
    }
  }

  const [wishlistResult, inventoryResult, offersResult, versionsResult, insightsResult, feedbackResult] =
    await Promise.all([
      targetStoreId
        ? listStoreWishlist(targetStoreId)
        : Promise.resolve({ items: [], tableReady: true }),
      targetStoreId
        ? listAdminInventory(targetStoreId).catch((err) => {
            console.error("[admin/page] listAdminInventory error:", err);
            return { items: [], skus: [], suppliers: [] };
          })
        : Promise.resolve({ items: [], skus: [], suppliers: [] }),
      listAdminOffers().catch((err) => {
        console.error("[admin/page] listAdminOffers error:", err);
        return [];
      }),
      targetStoreId
        ? listAdminVersions({ type: "all", storeId: targetStoreId }).catch(
            (err) => {
              console.error("[admin/page] listAdminVersions error:", err);
              return { versions: [], tablesReady: false };
            }
          )
        : Promise.resolve({ versions: [], tablesReady: false }),
      targetStoreId
        ? getSmartStockInsights({ storeId: targetStoreId }).catch((err) => {
            console.error("[admin/page] getSmartStockInsights error:", err);
            return { events: [], recommendations: [] };
          })
        : Promise.resolve({ events: [], recommendations: [] }),
      listUserFeedback({
        storeId: session.role === "superadmin" ? null : targetStoreId,
      }).catch((err) => {
        console.error("[admin/page] listUserFeedback error:", err);
        return {
          items: [],
          summary: {
            total: 0,
            positive: 0,
            neutral: 0,
            negative: 0,
            topCategories: [],
          },
          tableReady: false,
        };
      }),
    ]);

  return (
    <StoreAdminClient
      sessionUser={session}
      storeId={targetStoreId ?? ""}
      storeName={storeName}
      storeMeta={storeMeta}
      initialKpis={{
        totalOrders: orders.length,
        revenueExclVatAed: filsToAed(revenueExclVatFils),
        revenueInclVatAed: filsToAed(revenueInclVatFils),
        activeTodayCount,
        pendingFulfillmentCount,
      }}
      initialOrders={orders}
      initialWishlist={wishlistResult.items}
      wishlistTableReady={wishlistResult.tableReady}
      initialInventory={inventoryResult.items}
      initialSkus={inventoryResult.skus}
      initialSuppliers={inventoryResult.suppliers}
      initialOffers={offersResult}
      initialVersions={versionsResult.versions}
      versionsTableReady={versionsResult.tablesReady}
      stores={allStores}
      initialInsights={insightsResult}
      initialFeedback={feedbackResult.items}
      feedbackSummary={feedbackResult.summary}
      feedbackTableReady={feedbackResult.tableReady}
    />
  );
}
