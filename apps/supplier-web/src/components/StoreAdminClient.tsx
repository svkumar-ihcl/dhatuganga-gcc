"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import type {
  AdminInventoryRow,
  AdminOfferRow,
  AdminVersionRow,
} from "@/lib/adminPortalService";
import { formatAed } from "@/lib/pricing";
import { GmailShell, type GmailNavItem } from "./GmailShell";
import { MyWishlistCard } from "./MyWishlistCard";
import { SmartOcrModal } from "./SmartOcrModal";
import { WhatsAppShareButton } from "./WhatsAppShareButton";
import { formatWhatsAppMessage } from "@/lib/whatsappClient";
import type { StoreWishlistItem } from "@/lib/wishlistService";
import type {
  FeedbackCategory,
  FeedbackSentiment,
  FeedbackSummary,
  SmartInsightsPayload,
  UserFeedbackRow,
} from "@/lib/insightsService";

export interface AdminOrderItem {
  id: string;
  sku_id: string;
  qty: number;
  unit_price_aed: number;
  discount_aed: number;
  line_total_aed: number;
  skus:
    | { name_en: string; brand: string; unit_label: string }
    | Array<{ name_en: string; brand: string; unit_label: string }>
    | null;
}

export interface AdminOrderRow {
  id: string;
  store_order_number: number;
  store_id: string;
  source_channel: string;
  status: string;
  fulfillment_status: string;
  customer_name: string | null;
  customer_phone: string | null;
  subtotal_aed: number;
  discount_aed: number;
  vat_aed: number;
  total_aed: number;
  created_at: string;
  order_items: AdminOrderItem[];
}

export interface AdminKpis {
  totalOrders: number;
  revenueExclVatAed: number;
  revenueInclVatAed: number;
  activeTodayCount: number;
  pendingFulfillmentCount: number;
}

interface SkuOption {
  id: string;
  barcode: string;
  nameEn: string;
  brand: string;
  category: string;
  unitLabel: string;
  unitPriceAed: number;
  supplierId: string;
}

interface SupplierOption {
  id: string;
  companyName: string;
}

const FULFILLMENT_FLOW = [
  "confirmed",
  "packed",
  "out_for_delivery",
  "delivered",
] as const;

const FULFILLMENT_LABELS: Record<string, string> = {
  confirmed: "Confirmed",
  packed: "Packed",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
};

const CHANNEL_LABELS: Record<string, string> = {
  VOICE_AGENT: "Voice AI",
  APP: "Storefront",
  WHATSAPP: "WhatsApp",
};

function unwrapSku(
  val: AdminOrderItem["skus"]
): { name_en: string; brand: string; unit_label: string } | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

export function StoreAdminClient({
  sessionUser,
  storeId,
  storeName,
  storeMeta,
  initialKpis,
  initialOrders,
  initialWishlist = [],
  wishlistTableReady = true,
  initialInventory = [],
  initialSkus = [],
  initialSuppliers = [],
  initialOffers = [],
  initialVersions = [],
  versionsTableReady = true,
  stores = [],
  initialInsights,
  initialFeedback = [],
  feedbackSummary,
  feedbackTableReady = true,
}: {
  sessionUser: SessionUser;
  storeId: string;
  storeName: string;
  storeMeta: string;
  initialKpis: AdminKpis;
  initialOrders: AdminOrderRow[];
  initialWishlist?: StoreWishlistItem[];
  wishlistTableReady?: boolean;
  initialInventory?: AdminInventoryRow[];
  initialSkus?: SkuOption[];
  initialSuppliers?: SupplierOption[];
  initialOffers?: AdminOfferRow[];
  initialVersions?: AdminVersionRow[];
  versionsTableReady?: boolean;
  stores?: Array<{ id: string; name: string; emirate: string }>;
  initialInsights?: SmartInsightsPayload;
  initialFeedback?: UserFeedbackRow[];
  feedbackSummary?: FeedbackSummary;
  feedbackTableReady?: boolean;
}) {
  const router = useRouter();
  const [activeView, setActiveView] = useState<
    "overview" | "orders" | "queue" | "materials" | "offers" | "versions"
  >("orders");

  // Orders state
  const [orders, setOrders] = useState<AdminOrderRow[]>(initialOrders);
  const [wishlistItems, setWishlistItems] =
    useState<StoreWishlistItem[]>(initialWishlist);
  const [kpis, setKpis] = useState<AdminKpis>(initialKpis);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Materials & Stock state
  const [inventory, setInventory] =
    useState<AdminInventoryRow[]>(initialInventory);
  const [skus, setSkus] = useState<SkuOption[]>(initialSkus);
  const [suppliers] = useState<SupplierOption[]>(initialSuppliers);
  const [invSearch, setInvSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [editingMaterial, setEditingMaterial] =
    useState<AdminInventoryRow | null>(null);
  const [matSkuId, setMatSkuId] = useState("");
  const [matName, setMatName] = useState("");
  const [matBrand, setMatBrand] = useState("");
  const [matUnit, setMatUnit] = useState("kg");
  const [matPrice, setMatPrice] = useState("10");
  const [matStock, setMatStock] = useState("20");
  const [matDemand, setMatDemand] = useState("5");
  const [matSupplierId, setMatSupplierId] = useState(
    initialSuppliers[0]?.id ?? ""
  );
  const [savingMaterial, setSavingMaterial] = useState(false);

  // Offers & Promos state
  const [offers, setOffers] = useState<AdminOfferRow[]>(initialOffers);
  const [offerFilter, setOfferFilter] = useState<"all" | "active" | "paused">(
    "all"
  );
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [editingOffer, setEditingOffer] = useState<AdminOfferRow | null>(null);
  const [offerSkuId, setOfferSkuId] = useState(initialSkus[0]?.id ?? "");
  const [offerPromoType, setOfferPromoType] = useState<
    "VOLUME_TIER" | "NEW_BRAND_BONUS"
  >("VOLUME_TIER");
  const [offerTriggerQty, setOfferTriggerQty] = useState("20");
  const [offerTargetQty, setOfferTargetQty] = useState("50");
  const [offerDiscountPct, setOfferDiscountPct] = useState("8");
  const [offerBudget, setOfferBudget] = useState("5000");
  const [offerPitch, setOfferPitch] = useState("");
  const [offerExpiresAt, setOfferExpiresAt] = useState("");
  const [savingOffer, setSavingOffer] = useState(false);

  // Version History & OCR state
  const [versions, setVersions] = useState<AdminVersionRow[]>(initialVersions);
  const [versionsReady, setVersionsReady] = useState(versionsTableReady);
  const [versionTypeFilter, setVersionTypeFilter] = useState<
    "all" | "inventory" | "offers"
  >("all");
  const [previewVersion, setPreviewVersion] = useState<AdminVersionRow | null>(
    null
  );
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [ocrModalType, setOcrModalType] = useState<
    "inventory" | "offers" | null
  >(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  // Two-Way Feedback & Trust state
  const [feedbackList, setFeedbackList] =
    useState<UserFeedbackRow[]>(initialFeedback);
  const [fbSentiment, setFbSentiment] =
    useState<FeedbackSentiment>("positive");
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>("praise");
  const [fbMessage, setFbMessage] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!fbMessage.trim()) return;
    setSubmittingFeedback(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          sentiment: fbSentiment,
          category: fbCategory,
          message: fbMessage.trim(),
        }),
      });
      const payload = (await res.json()) as {
        item?: UserFeedbackRow;
        error?: string;
      };
      if (!res.ok || !payload.item) {
        throw new Error(payload.error ?? "Failed to submit feedback.");
      }
      setFeedbackList((prev) => [payload.item!, ...prev]);
      setFbMessage("");
      setSuccessMsg("Thank you! Feedback saved to Feedback & Trust log.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to submit feedback."
      );
    } finally {
      setSubmittingFeedback(false);
    }
  }

  async function handleSendWhatsAppAsset(
    assetType: "price_list" | "active_offers"
  ) {
    setSendingWhatsApp(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/whatsapp/send-asset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, assetType }),
      });
      const payload = (await res.json()) as {
        phoneE164?: string;
        status?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to send WhatsApp asset.");
      }
      setSuccessMsg(
        `WhatsApp Sent (${assetType === "active_offers" ? "Active Offers" : "Price List"}) to ${payload.phoneE164 ?? "store"} [${payload.status ?? "sent"}].`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "WhatsApp send failed."
      );
    } finally {
      setSendingWhatsApp(false);
    }
  }

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== "all" && order.fulfillment_status !== statusFilter) {
        return false;
      }
      if (channelFilter !== "all" && order.source_channel !== channelFilter) {
        return false;
      }
      if (!q) return true;

      const orderNum = `#${order.store_order_number}`;
      const customer = `${order.customer_name ?? ""} ${order.customer_phone ?? ""}`.toLowerCase();
      const itemsText = (order.order_items ?? [])
        .map((it) => unwrapSku(it.skus)?.name_en ?? "")
        .join(" ")
        .toLowerCase();

      return (
        orderNum.includes(q) ||
        String(order.store_order_number).includes(q) ||
        customer.includes(q) ||
        itemsText.includes(q)
      );
    });
  }, [orders, search, statusFilter, channelFilter]);

  const activeQueueOrders = useMemo(
    () => orders.filter((o) => o.fulfillment_status !== "delivered"),
    [orders]
  );

  const inventoryCategories = useMemo(() => {
    const cats = Array.from(
      new Set(inventory.map((i) => i.category).filter(Boolean))
    );
    cats.sort((a, b) => a.localeCompare(b));
    return cats;
  }, [inventory]);

  const filteredInventory = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return inventory.filter((i) => {
      if (categoryFilter !== "all" && i.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        i.nameEn.toLowerCase().includes(q) ||
        i.brand.toLowerCase().includes(q) ||
        i.barcode.toLowerCase().includes(q)
      );
    });
  }, [inventory, invSearch, categoryFilter]);

  const filteredOffers = useMemo(() => {
    return offers.filter((o) => {
      if (offerFilter === "active") return o.active;
      if (offerFilter === "paused") return !o.active;
      return true;
    });
  }, [offers, offerFilter]);

  const filteredVersions = useMemo(() => {
    if (versionTypeFilter === "all") return versions;
    return versions.filter((v) => v.entityType === versionTypeFilter);
  }, [versions, versionTypeFilter]);

  const latestInvVersion = useMemo(
    () => versions.find((v) => v.entityType === "inventory")?.versionNumber,
    [versions]
  );

  async function refreshVersions() {
    try {
      const res = await fetch(
        `/api/admin/versions?type=all&storeId=${encodeURIComponent(storeId)}`
      );
      if (!res.ok) return;
      const payload = (await res.json()) as {
        versions?: AdminVersionRow[];
        tablesReady?: boolean;
      };
      if (payload.versions) setVersions(payload.versions);
      if (typeof payload.tablesReady === "boolean") {
        setVersionsReady(payload.tablesReady);
      }
    } catch {
      // non-blocking
    }
  }

  async function refreshInventory() {
    const res = await fetch(
      `/api/admin/inventory?storeId=${encodeURIComponent(storeId)}`
    );
    const payload = (await res.json()) as {
      items?: AdminInventoryRow[];
      skus?: SkuOption[];
    };
    if (res.ok && payload.items) {
      setInventory(payload.items);
      if (payload.skus) setSkus(payload.skus);
    }
  }

  async function refreshOffers() {
    const res = await fetch("/api/admin/offers");
    const payload = (await res.json()) as { offers?: AdminOfferRow[] };
    if (res.ok && payload.offers) {
      setOffers(payload.offers);
    }
  }

  async function handleUpdateFulfillment(
    orderId: string,
    nextStatus: string
  ) {
    setUpdatingId(orderId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fulfillmentStatus: nextStatus }),
      });
      const payload = (await res.json()) as {
        order?: { id: string; fulfillment_status: string };
        error?: string;
      };
      if (!res.ok || !payload.order) {
        throw new Error(payload.error ?? "Failed to update status.");
      }

      setOrders((prev) => {
        const next = prev.map((o) =>
          o.id === orderId
            ? { ...o, fulfillment_status: payload.order!.fulfillment_status }
            : o
        );
        setKpis((k) => ({
          ...k,
          pendingFulfillmentCount: next.filter(
            (o) => o.fulfillment_status !== "delivered"
          ).length,
        }));
        return next;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update order."
      );
    } finally {
      setUpdatingId(null);
    }
  }

  function openAddMaterialModal() {
    setEditingMaterial(null);
    setMatSkuId("");
    setMatName("");
    setMatBrand("");
    setMatUnit("kg");
    setMatPrice("10");
    setMatStock("25");
    setMatDemand("5");
    setMatSupplierId(suppliers[0]?.id ?? "");
    setShowMaterialModal(true);
  }

  function openEditMaterialModal(row: AdminInventoryRow) {
    setEditingMaterial(row);
    setMatSkuId(row.skuId);
    setMatName(row.nameEn);
    setMatBrand(row.brand);
    setMatUnit(row.unitLabel);
    setMatPrice(String(row.unitPriceAed));
    setMatStock(String(row.currentStockQty));
    setMatDemand(String(row.avgDailySalesQty));
    setMatSupplierId(row.supplierId ?? suppliers[0]?.id ?? "");
    setShowMaterialModal(true);
  }

  async function handleSaveMaterial(e: React.FormEvent) {
    e.preventDefault();
    setSavingMaterial(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/admin/inventory", {
        method: editingMaterial ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingMaterial
            ? {
                id: editingMaterial.id,
                storeId,
                skuId: editingMaterial.skuId,
                nameEn: matName,
                unitLabel: matUnit,
                unitPriceAed: Number(matPrice),
                currentStockQty: Number(matStock),
                avgDailySalesQty: Number(matDemand),
              }
            : {
                storeId,
                skuId: matSkuId || undefined,
                nameEn: matName,
                brand: matBrand,
                unitLabel: matUnit,
                unitPriceAed: Number(matPrice),
                supplierId: matSupplierId,
                currentStockQty: Number(matStock),
                avgDailySalesQty: Number(matDemand),
              }
        ),
      });
      const payload = (await res.json()) as {
        items?: AdminInventoryRow[];
        skus?: SkuOption[];
        error?: string;
      };
      if (!res.ok || !payload.items) {
        throw new Error(payload.error ?? "Failed to save material.");
      }
      setInventory(payload.items);
      if (payload.skus) setSkus(payload.skus);
      setShowMaterialModal(false);
      setSuccessMsg("Material saved and recorded as a new version snapshot.");
      void refreshVersions();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save material."
      );
    } finally {
      setSavingMaterial(false);
    }
  }

  async function handleDeleteMaterial(row: AdminInventoryRow) {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(
        `/api/admin/inventory?id=${encodeURIComponent(
          row.id
        )}&storeId=${encodeURIComponent(storeId)}`,
        { method: "DELETE" }
      );
      const payload = (await res.json()) as {
        items?: AdminInventoryRow[];
        error?: string;
      };
      if (!res.ok || !payload.items) {
        throw new Error(payload.error ?? "Failed to delete material.");
      }
      setInventory(payload.items);
      setSuccessMsg(`Removed ${row.nameEn} and saved version snapshot.`);
      void refreshVersions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  function openAddOfferModal() {
    setEditingOffer(null);
    setOfferSkuId(skus[0]?.id ?? "");
    setOfferPromoType("VOLUME_TIER");
    setOfferTriggerQty("20");
    setOfferTargetQty("50");
    setOfferDiscountPct("8");
    setOfferBudget("5000");
    setOfferPitch("");
    setOfferExpiresAt("");
    setShowOfferModal(true);
  }

  function openEditOfferModal(row: AdminOfferRow) {
    setEditingOffer(row);
    setOfferSkuId(row.skuId);
    setOfferPromoType(
      row.promoType === "NEW_BRAND_BONUS" ? "NEW_BRAND_BONUS" : "VOLUME_TIER"
    );
    setOfferTriggerQty(String(row.triggerMinQty));
    setOfferTargetQty(String(row.targetPromoQty));
    setOfferDiscountPct(String(row.discountPct));
    setOfferBudget(String(row.budgetRemainingAed));
    setOfferPitch(row.pitchHintEn);
    setOfferExpiresAt(row.expiresAt ? row.expiresAt.slice(0, 10) : "");
    setShowOfferModal(true);
  }

  async function handleSaveOffer(e: React.FormEvent) {
    e.preventDefault();
    setSavingOffer(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/admin/offers", {
        method: editingOffer ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingOffer
            ? {
                id: editingOffer.id,
                storeId,
                promoType: offerPromoType,
                triggerMinQty: Number(offerTriggerQty),
                targetPromoQty: Number(offerTargetQty),
                discountPct: Number(offerDiscountPct),
                budgetRemainingAed: Number(offerBudget),
                pitchHintEn: offerPitch,
                expiresAt: offerExpiresAt || null,
              }
            : {
                storeId,
                skuId: offerSkuId,
                promoType: offerPromoType,
                triggerMinQty: Number(offerTriggerQty),
                targetPromoQty: Number(offerTargetQty),
                discountPct: Number(offerDiscountPct),
                budgetRemainingAed: Number(offerBudget),
                pitchHintEn: offerPitch,
                expiresAt: offerExpiresAt || null,
              }
        ),
      });
      const payload = (await res.json()) as {
        offers?: AdminOfferRow[];
        error?: string;
      };
      if (!res.ok || !payload.offers) {
        throw new Error(payload.error ?? "Failed to save offer.");
      }
      setOffers(payload.offers);
      setShowOfferModal(false);
      setSuccessMsg("Offer saved and recorded as a new version snapshot.");
      void refreshVersions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save offer.");
    } finally {
      setSavingOffer(false);
    }
  }

  async function handleToggleOffer(row: AdminOfferRow) {
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/offers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          storeId,
          active: !row.active,
        }),
      });
      const payload = (await res.json()) as {
        offers?: AdminOfferRow[];
        error?: string;
      };
      if (!res.ok || !payload.offers) {
        throw new Error(payload.error ?? "Failed to toggle offer.");
      }
      setOffers(payload.offers);
      void refreshVersions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Toggle failed.");
    }
  }

  async function handleDeleteOffer(row: AdminOfferRow) {
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/admin/offers?id=${encodeURIComponent(
          row.id
        )}&storeId=${encodeURIComponent(storeId)}`,
        { method: "DELETE" }
      );
      const payload = (await res.json()) as {
        offers?: AdminOfferRow[];
        error?: string;
      };
      if (!res.ok || !payload.offers) {
        throw new Error(payload.error ?? "Failed to delete offer.");
      }
      setOffers(payload.offers);
      setSuccessMsg(`Deleted offer for ${row.skuName}.`);
      void refreshVersions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  async function handleCsvUpload(
    type: "inventory" | "offers",
    file: File | null
  ) {
    if (!file) return;
    setImportingCsv(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const formData = new FormData();
      formData.append("type", type);
      formData.append("storeId", storeId);
      formData.append("file", file);

      const res = await fetch("/api/admin/import", {
        method: "POST",
        body: formData,
      });
      const payload = (await res.json()) as {
        importedCount?: number;
        inventory?: AdminInventoryRow[];
        offers?: AdminOfferRow[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "CSV import failed.");
      }
      if (payload.inventory) setInventory(payload.inventory);
      if (payload.offers) setOffers(payload.offers);
      setSuccessMsg(
        `Imported ${payload.importedCount ?? 0} ${type} rows from CSV and saved a new version snapshot.`
      );
      void refreshVersions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setImportingCsv(false);
    }
  }

  async function handleRestoreVersion(ver: AdminVersionRow) {
    setRestoringId(ver.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/admin/versions/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          versionId: ver.id,
          entityType: ver.entityType,
          storeId,
        }),
      });
      const payload = (await res.json()) as {
        inventory?: AdminInventoryRow[];
        offers?: AdminOfferRow[];
        versions?: AdminVersionRow[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to restore version.");
      }
      if (payload.inventory) setInventory(payload.inventory);
      if (payload.offers) setOffers(payload.offers);
      if (payload.versions) setVersions(payload.versions);
      setSuccessMsg(
        `Restored ${ver.entityType} to v${ver.versionNumber} and saved a new restore snapshot.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Restore failed.");
    } finally {
      setRestoringId(null);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const navItems: GmailNavItem[] = [
    {
      id: "overview",
      label: "Overview / KPIs",
      icon: (
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect width="7" height="9" x="3" y="3" rx="1" />
          <rect width="7" height="5" x="14" y="3" rx="1" />
          <rect width="7" height="9" x="14" y="12" rx="1" />
          <rect width="7" height="5" x="3" y="16" rx="1" />
        </svg>
      ),
    },
    {
      id: "orders",
      label: "Orders",
      badge: kpis.pendingFulfillmentCount,
      icon: (
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <path d="M12 11h4" />
          <path d="M12 16h4" />
          <path d="M8 11h.01" />
          <path d="M8 16h.01" />
        </svg>
      ),
    },
    {
      id: "queue",
      label: "Fulfillment Queue",
      badge: activeQueueOrders.length,
      icon: (
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
          <path d="M15 18H9" />
          <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
          <circle cx="17" cy="18" r="2" />
          <circle cx="7" cy="18" r="2" />
        </svg>
      ),
    },
    {
      id: "materials",
      label: "Materials & Stock",
      badge: inventory.length,
      icon: (
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M16.5 9.4 7.55 4.24" />
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.29 7 12 12 20.71 7" />
          <line x1="12" x2="12" y1="22" y2="12" />
        </svg>
      ),
    },
    {
      id: "offers",
      label: "Offers & Promos",
      badge: offers.length,
      icon: (
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
          <path d="M7 7h.01" />
        </svg>
      ),
    },
    {
      id: "versions",
      label: "Version History",
      badge: versions.length,
      icon: (
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M12 7v5l4 2" />
        </svg>
      ),
    },
  ];

  return (
    <GmailShell
      brandTitle="Dhatuganga"
      brandSubtitle={storeName}
      navItems={navItems}
      activeView={activeView}
      onSelectView={(id) =>
        setActiveView(
          id as
            | "overview"
            | "orders"
            | "queue"
            | "materials"
            | "offers"
            | "versions"
        )
      }
      headerRight={
        <>
          {sessionUser.role === "superadmin" && stores.length > 0 && (
            <select
              aria-label="Switch Store"
              className="gmail-store-select"
              value={storeId}
              onChange={(e) => {
                router.push(`/admin?storeId=${encodeURIComponent(e.target.value)}`);
              }}
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.emirate})
                </option>
              ))}
            </select>
          )}
          <span className="pill" style={{ fontSize: 12 }}>
            Role: {sessionUser.role}
          </span>
          <Link
            href="/store"
            className="btn-primary"
            style={{
              textDecoration: "none",
              padding: "8px 14px",
              fontSize: 13,
            }}
          >
            Voice AI
          </Link>
        </>
      }
      renderBottomNav={(collapsed, closeMobile) => (
        <>
          <Link
            href="/"
            className="gmail-nav-item"
            title="Home"
            onClick={closeMobile}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
            {!collapsed && <span className="gmail-nav-label">Home</span>}
          </Link>

          <Link
            href="/store"
            className="gmail-nav-item"
            title="Store & Voice AI"
            onClick={closeMobile}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" x2="12" y1="19" y2="22" />
            </svg>
            {!collapsed && (
              <span className="gmail-nav-label">Store &amp; Voice AI</span>
            )}
          </Link>

          {!collapsed && (
            <div className="gmail-role-box">
              ROLE: {sessionUser.role.toUpperCase()}
            </div>
          )}

          <button
            type="button"
            className="gmail-nav-item"
            disabled={loggingOut}
            onClick={handleLogout}
            title="Logout"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" x2="9" y1="12" y2="12" />
            </svg>
            {!collapsed && (
              <span className="gmail-nav-label">
                {loggingOut ? "Logging out..." : "Logout"}
              </span>
            )}
          </button>
        </>
      )}
    >
      {errorMsg && (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="alert alert-success" style={{ marginBottom: 14 }}>
          {successMsg}
        </div>
      )}

      {/* View 1: Overview / KPIs */}
      {activeView === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <section className="kpi-grid" aria-label="Store KPIs">
            <div className="kpi-card">
              <div className="kpi-label">Total Orders</div>
              <div className="kpi-value">{kpis.totalOrders}</div>
              <div className="kpi-sub">Sequential #1001+</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Revenue (Incl. 5% VAT)</div>
              <div className="kpi-value">
                {formatAed(kpis.revenueInclVatAed)}
              </div>
              <div className="kpi-sub">
                Excl. VAT: {formatAed(kpis.revenueExclVatAed)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Active Today (GST)</div>
              <div className="kpi-value">{kpis.activeTodayCount}</div>
              <div className="kpi-sub">Asia/Dubai calendar day</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Pending Fulfillment</div>
              <div className="kpi-value">{kpis.pendingFulfillmentCount}</div>
              <div className="kpi-sub">Confirmed / Packed / En route</div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Recent Store Activity</h2>
                <p className="card-subtitle">{storeMeta}</p>
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setActiveView("orders")}
              >
                View All Orders
              </button>
            </div>
            {orders.length === 0 ? (
              <p className="card-subtitle">No orders recorded yet.</p>
            ) : (
              <div className="sku-list">
                {orders.slice(0, 4).map((order) => (
                  <div key={order.id} className="sku-card">
                    <div className="sku-card-top">
                      <span className="sku-card-title">
                        Order #{order.store_order_number} •{" "}
                        {CHANNEL_LABELS[order.source_channel] ??
                          order.source_channel}
                      </span>
                      <span className="badge-ok">
                        {FULFILLMENT_LABELS[order.fulfillment_status] ??
                          order.fulfillment_status}
                      </span>
                    </div>
                    <div className="sku-card-bottom">
                      <div className="sku-card-meta">
                        <span>{new Date(order.created_at).toLocaleString()}</span>
                        <span>
                          Total:{" "}
                          <strong>{formatAed(Number(order.total_aed))}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {storeId && (
            <MyWishlistCard
              storeId={storeId}
              items={wishlistItems}
              tableReady={wishlistTableReady}
              onItemsChange={setWishlistItems}
            />
          )}

          {/* Smart Insights Card */}
          {initialInsights && initialInsights.recommendations.length > 0 && (
            <section
              className="card"
              style={{
                borderColor: "#b7dfc9",
                background: "var(--primary-soft)",
              }}
            >
              <div className="card-header">
                <div>
                  <span className="brand-eyebrow">Smart Insights</span>
                  <h2 className="card-title" style={{ marginTop: 6 }}>
                    Upcoming Festival &amp; Local Demand Alerts
                  </h2>
                  <p className="card-subtitle">
                    Proactive stocking recommendations based on upcoming GCC
                    events, store cover, and supplier slabs.
                  </p>
                </div>
                <Link
                  href="/store"
                  className="btn-primary"
                  style={{ textDecoration: "none", fontSize: 13 }}
                >
                  Order on Voice AI
                </Link>
              </div>
              <div className="sku-list">
                {initialInsights.recommendations.map((rec) => (
                  <div key={rec.skuId} className="sku-card">
                    <div className="sku-card-top">
                      <span className="sku-card-title">{rec.skuName}</span>
                      <span className="badge-ok">
                        {rec.eventTitle} • {rec.demandMultiplier}x
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {rec.whyMessage}
                      {rec.promoSummary ? ` (${rec.promoSummary})` : ""}
                    </div>
                    <div className="sku-card-bottom">
                      <div className="sku-card-meta">
                        <span>
                          Cover:{" "}
                          <strong>
                            {rec.currentStockQty} {rec.unitLabel}
                          </strong>{" "}
                          ({rec.daysRemaining}d left)
                        </span>
                        <span>
                          Recommended:{" "}
                          <strong>
                            {rec.recommendedQty} {rec.unitLabel}
                          </strong>
                        </span>
                      </div>
                      <Link
                        href="/store"
                        className="btn-inline"
                        style={{ textDecoration: "none" }}
                      >
                        + Add to Cart on /store
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Feedback & Trust Section */}
          <section className="card">
            <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
              <div>
                <h2 className="card-title">
                  Feedback &amp; Trust ({feedbackList.length})
                </h2>
                <p className="card-subtitle">
                  Open two-way feedback from Voice AI, WhatsApp, and Store Admin
                  portal.
                </p>
              </div>
              {feedbackSummary && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="badge-ok">
                    Positive: {feedbackSummary.positive}
                  </span>
                  <span className="pill">
                    Neutral: {feedbackSummary.neutral}
                  </span>
                  <span className="badge-urgent">
                    Negative: {feedbackSummary.negative}
                  </span>
                </div>
              )}
            </div>

            {!feedbackTableReady && (
              <div className="alert alert-error" style={{ marginBottom: 12 }}>
                Run{" "}
                <code>
                  supabase/migrations/20261230_smart_insights_and_feedback.sql
                </code>{" "}
                in Supabase SQL Editor to persist feedback rows.
              </div>
            )}

            <form
              className="form-stack"
              onSubmit={handleSubmitFeedback}
              style={{ marginBottom: 16 }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                }}
              >
                <div className="field">
                  <label htmlFor="fbSentiment">Sentiment</label>
                  <select
                    id="fbSentiment"
                    value={fbSentiment}
                    onChange={(e) =>
                      setFbSentiment(e.target.value as FeedbackSentiment)
                    }
                  >
                    <option value="positive">Positive</option>
                    <option value="neutral">Neutral</option>
                    <option value="negative">Negative</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="fbCategory">Category</label>
                  <select
                    id="fbCategory"
                    value={fbCategory}
                    onChange={(e) =>
                      setFbCategory(e.target.value as FeedbackCategory)
                    }
                  >
                    <option value="praise">Praise</option>
                    <option value="pricing">Pricing</option>
                    <option value="delivery">Delivery</option>
                    <option value="quality">Quality</option>
                    <option value="missing_sku">Missing SKU</option>
                    <option value="app_ux">App UX</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  type="text"
                  required
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value)}
                  placeholder="Share pricing, delivery, missing SKU, or product feedback..."
                  style={{
                    flex: "1 1 240px",
                    padding: "9px 12px",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontSize: 13,
                  }}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submittingFeedback}
                >
                  {submittingFeedback ? "Saving..." : "Submit Feedback"}
                </button>
              </div>
            </form>

            {feedbackList.length === 0 ? (
              <p className="card-subtitle">No feedback submitted yet.</p>
            ) : (
              <div className="sku-list">
                {feedbackList.slice(0, 6).map((fb) => (
                  <div key={fb.id} className="sku-card">
                    <div className="sku-card-top">
                      <span className="sku-card-title">{fb.message}</span>
                      <span
                        className={
                          fb.sentiment === "positive"
                            ? "badge-ok"
                            : fb.sentiment === "negative"
                              ? "badge-urgent"
                              : "badge-low"
                        }
                      >
                        {fb.sentiment} • {fb.category}
                      </span>
                    </div>
                    <div className="sku-card-meta">
                      <span>Channel: {fb.channel}</span>
                      <span>{new Date(fb.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* View 2 (Default): Orders Management Table */}
      {activeView === "orders" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 className="card-title">
                Orders Management ({filteredOrders.length})
              </h2>
              <p className="card-subtitle">
                Strictly scoped to {storeName}. Update fulfillment status in one
                click.
              </p>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search #1001, SKU, customer..."
                style={{
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <option value="all">All Statuses</option>
                {FULFILLMENT_FLOW.map((st) => (
                  <option key={st} value={st}>
                    {FULFILLMENT_LABELS[st]}
                  </option>
                ))}
              </select>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                style={{
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <option value="all">All Channels</option>
                <option value="VOICE_AGENT">Voice AI</option>
                <option value="APP">Storefront</option>
                <option value="WHATSAPP">WhatsApp</option>
              </select>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Channel &amp; Customer</th>
                  <th>Itemized SKUs</th>
                  <th>AED &amp; 5% VAT</th>
                  <th>Fulfillment</th>
                  <th>Quick Advance</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: "var(--text-muted)" }}>
                      No orders match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order) => {
                    const flowIdx = FULFILLMENT_FLOW.indexOf(
                      order.fulfillment_status as (typeof FULFILLMENT_FLOW)[number]
                    );
                    const nextStep =
                      flowIdx >= 0 && flowIdx < FULFILLMENT_FLOW.length - 1
                        ? FULFILLMENT_FLOW[flowIdx + 1]
                        : null;

                    return (
                      <tr key={order.id}>
                        <td>
                          <strong style={{ fontSize: 15 }}>
                            #{order.store_order_number}
                          </strong>
                          <div
                            style={{ fontSize: 11, color: "var(--text-muted)" }}
                          >
                            {new Date(order.created_at).toLocaleString()}
                          </div>
                        </td>
                        <td>
                          <span className="pill">
                            {CHANNEL_LABELS[order.source_channel] ??
                              order.source_channel}
                          </span>
                          <div
                            style={{
                              fontSize: 12,
                              color: "var(--text-muted)",
                              marginTop: 4,
                            }}
                          >
                            {order.customer_name ?? storeName}
                          </div>
                        </td>
                        <td>
                          {(order.order_items ?? []).map((it) => {
                            const sku = unwrapSku(it.skus);
                            return (
                              <div key={it.id} style={{ marginBottom: 2 }}>
                                <strong>
                                  {it.qty} {sku?.unit_label ?? "unit"}
                                </strong>{" "}
                                {sku?.name_en ?? "SKU"}
                              </div>
                            );
                          })}
                        </td>
                        <td>
                          <strong>{formatAed(Number(order.total_aed))}</strong>
                          <div
                            style={{ fontSize: 11, color: "var(--text-muted)" }}
                          >
                            Sub: {formatAed(Number(order.subtotal_aed))} • Disc: -
                            {formatAed(Number(order.discount_aed))} • VAT:{" "}
                            {formatAed(Number(order.vat_aed))}
                          </div>
                        </td>
                        <td>
                          <select
                            aria-label={`Fulfillment status for order #${order.store_order_number}`}
                            value={order.fulfillment_status}
                            disabled={updatingId === order.id}
                            onChange={(e) =>
                              handleUpdateFulfillment(order.id, e.target.value)
                            }
                            style={{
                              padding: "6px 8px",
                              borderRadius: 6,
                              border: "1px solid var(--border)",
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            {FULFILLMENT_FLOW.map((st) => (
                              <option key={st} value={st}>
                                {FULFILLMENT_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          {nextStep ? (
                            <button
                              type="button"
                              className="btn-inline"
                              disabled={updatingId === order.id}
                              onClick={() =>
                                handleUpdateFulfillment(order.id, nextStep)
                              }
                            >
                              Mark {FULFILLMENT_LABELS[nextStep]}
                            </button>
                          ) : (
                            <span className="status-badge status-active">
                              Completed
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* View 3: Fulfillment Queue */}
      {activeView === "queue" && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                Active Fulfillment Queue ({activeQueueOrders.length})
              </h2>
              <p className="card-subtitle">
                Confirmed, packed, and out-for-delivery orders ready for quick
                dispatch updates.
              </p>
            </div>
          </div>

          {activeQueueOrders.length === 0 ? (
            <p className="card-subtitle">
              All orders for {storeName} have been delivered.
            </p>
          ) : (
            <div className="sku-list">
              {activeQueueOrders.map((order) => {
                const flowIdx = FULFILLMENT_FLOW.indexOf(
                  order.fulfillment_status as (typeof FULFILLMENT_FLOW)[number]
                );
                const nextStep =
                  flowIdx >= 0 && flowIdx < FULFILLMENT_FLOW.length - 1
                    ? FULFILLMENT_FLOW[flowIdx + 1]
                    : null;

                return (
                  <div key={order.id} className="sku-card">
                    <div className="sku-card-top">
                      <span className="sku-card-title">
                        Order #{order.store_order_number} •{" "}
                        {CHANNEL_LABELS[order.source_channel] ??
                          order.source_channel}
                      </span>
                      <span className="badge-low">
                        {FULFILLMENT_LABELS[order.fulfillment_status] ??
                          order.fulfillment_status}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 13,
                        color: "var(--text-muted)",
                        lineHeight: 1.45,
                      }}
                    >
                      {(order.order_items ?? [])
                        .map((it) => {
                          const sku = unwrapSku(it.skus);
                          return `${it.qty} ${sku?.unit_label ?? "unit"} ${
                            sku?.name_en ?? "SKU"
                          }`;
                        })
                        .join(" • ")}
                    </div>

                    <div className="sku-card-bottom">
                      <div className="sku-card-meta">
                        <span>
                          Total:{" "}
                          <strong>{formatAed(Number(order.total_aed))}</strong>
                        </span>
                        <span>
                          {new Date(order.created_at).toLocaleString()}
                        </span>
                      </div>

                      {nextStep && (
                        <button
                          type="button"
                          className="btn-primary sku-order-btn"
                          disabled={updatingId === order.id}
                          onClick={() =>
                            handleUpdateFulfillment(order.id, nextStep)
                          }
                        >
                          {updatingId === order.id
                            ? "Updating..."
                            : `Mark ${FULFILLMENT_LABELS[nextStep]}`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* View 4: Materials & Stock (CRUD + CSV + Smart OCR) */}
      {activeView === "materials" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap", gap: 12 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 className="card-title">
                  Materials &amp; Stock ({filteredInventory.length})
                </h2>
                {latestInvVersion !== undefined && (
                  <span className="pill pill-green" style={{ fontSize: 11 }}>
                    Version v{latestInvVersion}
                  </span>
                )}
              </div>
              <p className="card-subtitle">
                Full CRUD for {storeName}. Every save records a version
                snapshot.
              </p>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="search"
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
                placeholder="Search SKU, brand, barcode..."
                style={{
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              />
              <button
                type="button"
                className="btn-primary"
                onClick={openAddMaterialModal}
              >
                + Add Material
              </button>
              <a
                href={`/api/admin/export?type=inventory&storeId=${encodeURIComponent(
                  storeId
                )}`}
                className="btn-ghost"
                style={{
                  textDecoration: "none",
                  border: "1px solid var(--border)",
                }}
              >
                Download CSV
              </a>
              <label
                className="btn-ghost"
                style={{ cursor: "pointer", border: "1px solid var(--border)" }}
              >
                {importingCsv ? "Importing..." : "Upload CSV"}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  style={{ display: "none" }}
                  disabled={importingCsv}
                  onChange={(e) =>
                    void handleCsvUpload(
                      "inventory",
                      e.target.files?.[0] ?? null
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="btn-inline"
                onClick={() => setOcrModalType("inventory")}
              >
                Smart OCR Scan
              </button>
              <WhatsAppShareButton
                storeId={storeId}
                phoneE164={storeMeta.match(/\+?\d[\d\s-]{7,}/)?.[0] ?? ""}
                assetType="price_list"
                label="Send Price List via WhatsApp"
                fallbackText={formatWhatsAppMessage({
                  type: "price_list",
                  storeName,
                  items: filteredInventory.slice(0, 20).map((i) => ({
                    nameEn: i.nameEn,
                    unitLabel: i.unitLabel,
                    unitPriceAed: i.unitPriceAed,
                    currentStockQty: i.currentStockQty,
                  })),
                })}
                onSent={(msg) => setSuccessMsg(msg)}
              />
            </div>
          </div>

          {inventoryCategories.length > 0 && (
            <div className="quick-chip-row" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="quick-chip-btn"
                style={
                  categoryFilter === "all"
                    ? {
                        background: "var(--primary-soft)",
                        borderColor: "var(--primary)",
                        color: "var(--primary)",
                      }
                    : undefined
                }
                onClick={() => setCategoryFilter("all")}
              >
                All ({inventory.length})
              </button>
              {inventoryCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className="quick-chip-btn"
                  style={
                    categoryFilter === cat
                      ? {
                          background: "var(--primary-soft)",
                          borderColor: "var(--primary)",
                          color: "var(--primary)",
                        }
                      : undefined
                  }
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Material / SKU</th>
                  <th>Stock Qty</th>
                  <th>Daily Demand</th>
                  <th>Cover</th>
                  <th>Unit Price</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: "var(--text-muted)" }}>
                      No materials found.
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.nameEn}</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          {item.brand} • {item.barcode}
                        </div>
                      </td>
                      <td>
                        <strong>
                          {item.currentStockQty} {item.unitLabel}
                        </strong>
                      </td>
                      <td>
                        {item.avgDailySalesQty} {item.unitLabel}/day
                      </td>
                      <td>
                        <span
                          className={
                            item.daysRemaining < 4
                              ? "badge-urgent"
                              : item.daysRemaining <= 10
                                ? "badge-low"
                                : "badge-ok"
                          }
                        >
                          {item.daysRemaining}d left
                        </span>
                        <div className="cover-bar-track" aria-hidden="true">
                          <div
                            className={`cover-bar-fill ${
                              item.daysRemaining < 4
                                ? "cover-bar-red"
                                : item.daysRemaining <= 10
                                  ? "cover-bar-amber"
                                  : "cover-bar-green"
                            }`}
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(8, Math.round((item.daysRemaining / 15) * 100))
                              )}%`,
                            }}
                          />
                        </div>
                      </td>
                      <td>
                        <strong>{formatAed(item.unitPriceAed)}</strong>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => openEditMaterialModal(item)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ color: "var(--danger)" }}
                            onClick={() => void handleDeleteMaterial(item)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* View 5: Offers & Promos (CRUD + CSV + Smart OCR) */}
      {activeView === "offers" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap", gap: 12 }}>
            <div>
              <h2 className="card-title">
                Offers &amp; Promos ({filteredOffers.length})
              </h2>
              <p className="card-subtitle">
                View all active &amp; paused supplier volume slabs and launch
                offers.
              </p>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <select
                value={offerFilter}
                onChange={(e) =>
                  setOfferFilter(
                    e.target.value as "all" | "active" | "paused"
                  )
                }
                style={{
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <option value="all">All Offers</option>
                <option value="active">Active Only</option>
                <option value="paused">Paused Only</option>
              </select>
              <button
                type="button"
                className="btn-primary"
                onClick={openAddOfferModal}
              >
                + Add Offer
              </button>
              <a
                href="/api/admin/export?type=offers"
                className="btn-ghost"
                style={{
                  textDecoration: "none",
                  border: "1px solid var(--border)",
                }}
              >
                Download CSV
              </a>
              <label
                className="btn-ghost"
                style={{ cursor: "pointer", border: "1px solid var(--border)" }}
              >
                {importingCsv ? "Importing..." : "Upload CSV"}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  style={{ display: "none" }}
                  disabled={importingCsv}
                  onChange={(e) =>
                    void handleCsvUpload("offers", e.target.files?.[0] ?? null)
                  }
                />
              </label>
              <button
                type="button"
                className="btn-inline"
                onClick={() => setOcrModalType("offers")}
              >
                Smart OCR Scan
              </button>
              <WhatsAppShareButton
                storeId={storeId}
                phoneE164={storeMeta.match(/\+?\d[\d\s-]{7,}/)?.[0] ?? ""}
                assetType="active_offers"
                label="Send Offers via WhatsApp"
                fallbackText={formatWhatsAppMessage({
                  type: "active_offers",
                  storeName,
                  offers: filteredOffers
                    .filter((o) => o.active)
                    .slice(0, 15)
                    .map((o) => ({
                      skuName: o.skuName,
                      unitLabel: o.unitLabel,
                      unitPriceAed: o.unitPriceAed,
                      targetPromoQty: o.targetPromoQty,
                      discountPct: o.discountPct,
                      supplierName: o.supplierName,
                    })),
                })}
                onSent={(msg) => setSuccessMsg(msg)}
              />
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>SKU &amp; Supplier</th>
                  <th>Type &amp; Slab</th>
                  <th>Discount</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOffers.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ color: "var(--text-muted)" }}>
                      No offers match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredOffers.map((offer) => (
                    <tr key={offer.id}>
                      <td>
                        <strong>{offer.skuName}</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          {offer.supplierName} • {offer.pitchHintEn}
                        </div>
                      </td>
                      <td>
                        <span
                          className={
                            offer.promoType === "NEW_BRAND_BONUS"
                              ? "badge-cross-sell"
                              : "badge-ok"
                          }
                        >
                          {offer.promoType}
                        </span>
                        <div style={{ fontSize: 12, marginTop: 4 }}>
                          {offer.triggerMinQty} →{" "}
                          <strong>
                            {offer.targetPromoQty} {offer.unitLabel}
                          </strong>
                        </div>
                      </td>
                      <td>
                        <strong>{offer.discountPct}% off</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          Budget: {formatAed(offer.budgetRemainingAed)}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            offer.active ? "status-active" : "status-paused"
                          }`}
                        >
                          {offer.active ? "Active" : "Paused"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => openEditOfferModal(offer)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => void handleToggleOffer(offer)}
                          >
                            {offer.active ? "Pause" : "Activate"}
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ color: "var(--danger)" }}
                            onClick={() => void handleDeleteOffer(offer)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* View 6: Version History */}
      {activeView === "versions" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap", gap: 12 }}>
            <div>
              <h2 className="card-title">
                Version History ({filteredVersions.length})
              </h2>
              <p className="card-subtitle">
                Every manual edit, CSV import, OCR scan, and restore creates an
                immutable snapshot.
              </p>
            </div>

            <select
              value={versionTypeFilter}
              onChange={(e) =>
                setVersionTypeFilter(
                  e.target.value as "all" | "inventory" | "offers"
                )
              }
              style={{
                padding: "8px 10px",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 13,
              }}
            >
              <option value="all">All Versions</option>
              <option value="inventory">Inventory Only</option>
              <option value="offers">Offers Only</option>
            </select>
          </div>

          {!versionsReady && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              Version tables (<code>inventory_versions</code> /{" "}
              <code>promotion_versions</code>) are not yet created in Supabase.
              Run the SQL migration in{" "}
              <code>supabase/migrations/20261229_admin_versioning_and_ocr.sql</code>
              .
            </div>
          )}

          {filteredVersions.length === 0 ? (
            <p className="card-subtitle">
              No snapshots yet. Edit a material or offer, upload a CSV, or scan
              with Smart OCR to create v1.
            </p>
          ) : (
            <div className="sku-list">
              {filteredVersions.map((ver) => (
                <div key={ver.id} className="sku-card">
                  <div className="sku-card-top">
                    <span className="sku-card-title">
                      {ver.entityType === "inventory" ? "Inventory" : "Offers"}{" "}
                      v{ver.versionNumber} — {ver.changeSummary || "Snapshot"}
                    </span>
                    <span className="badge-ok" style={{ textTransform: "uppercase" }}>
                      {ver.source}
                    </span>
                  </div>
                  <div className="sku-card-bottom">
                    <div className="sku-card-meta">
                      <span>
                        By <strong>{ver.createdBy}</strong>
                      </span>
                      <span>{new Date(ver.createdAt).toLocaleString()}</span>
                      <span>{ver.snapshotJson.length} rows</span>
                    </div>

                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setPreviewVersion(ver)}
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        className="btn-inline"
                        disabled={restoringId === ver.id}
                        onClick={() => void handleRestoreVersion(ver)}
                      >
                        {restoringId === ver.id
                          ? "Restoring..."
                          : "Restore Version"}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Add / Edit Material Modal */}
      {showMaterialModal && (
        <div
          className="cart-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMaterialModal(false);
          }}
        >
          <div
            className="card"
            style={{ margin: "auto", width: "100%", maxWidth: 480 }}
          >
            <div className="card-header">
              <h2 className="card-title">
                {editingMaterial ? "Edit Material" : "Add Material"}
              </h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowMaterialModal(false)}
              >
                ✕
              </button>
            </div>
            <form className="form-stack" onSubmit={handleSaveMaterial}>
              {!editingMaterial && (
                <div className="field">
                  <label htmlFor="matSkuSelect">
                    Existing SKU (optional — leave blank for new material)
                  </label>
                  <select
                    id="matSkuSelect"
                    value={matSkuId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMatSkuId(val);
                      const found = skus.find((s) => s.id === val);
                      if (found) {
                        setMatName(found.nameEn);
                        setMatBrand(found.brand);
                        setMatUnit(found.unitLabel);
                        setMatPrice(String(found.unitPriceAed));
                      }
                    }}
                  >
                    <option value="">+ Create New Material SKU</option>
                    {skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nameEn} ({s.unitLabel} • {formatAed(s.unitPriceAed)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="field">
                <label htmlFor="matName">Material Name</label>
                <input
                  id="matName"
                  type="text"
                  required={!matSkuId}
                  value={matName}
                  onChange={(e) => setMatName(e.target.value)}
                  placeholder="e.g. Fine White Sugar 1kg"
                />
              </div>

              {!editingMaterial && !matSkuId && (
                <div className="field">
                  <label htmlFor="matSupplier">Supplier</label>
                  <select
                    id="matSupplier"
                    value={matSupplierId}
                    onChange={(e) => setMatSupplierId(e.target.value)}
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field">
                  <label htmlFor="matUnit">Unit</label>
                  <input
                    id="matUnit"
                    type="text"
                    required
                    value={matUnit}
                    onChange={(e) => setMatUnit(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="matPrice">Unit Price (AED)</label>
                  <input
                    id="matPrice"
                    type="number"
                    step="0.01"
                    required
                    value={matPrice}
                    onChange={(e) => setMatPrice(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field">
                  <label htmlFor="matStock">Current Stock Qty</label>
                  <input
                    id="matStock"
                    type="number"
                    step="0.1"
                    required
                    value={matStock}
                    onChange={(e) => setMatStock(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="matDemand">Avg Daily Sales Qty</label>
                  <input
                    id="matDemand"
                    type="number"
                    step="0.1"
                    required
                    value={matDemand}
                    onChange={(e) => setMatDemand(e.target.value)}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="btn-primary"
                disabled={savingMaterial}
              >
                {savingMaterial
                  ? "Saving..."
                  : editingMaterial
                    ? "Save Changes & Version"
                    : "Add Material & Save Version"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Offer Modal */}
      {showOfferModal && (
        <div
          className="cart-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowOfferModal(false);
          }}
        >
          <div
            className="card"
            style={{ margin: "auto", width: "100%", maxWidth: 480 }}
          >
            <div className="card-header">
              <h2 className="card-title">
                {editingOffer ? "Edit Offer" : "Add Offer"}
              </h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowOfferModal(false)}
              >
                ✕
              </button>
            </div>
            <form className="form-stack" onSubmit={handleSaveOffer}>
              {!editingOffer && (
                <div className="field">
                  <label htmlFor="offerSku">Target SKU</label>
                  <select
                    id="offerSku"
                    value={offerSkuId}
                    onChange={(e) => setOfferSkuId(e.target.value)}
                  >
                    {skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nameEn} ({formatAed(s.unitPriceAed)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="field">
                <label htmlFor="offerType">Offer Type</label>
                <select
                  id="offerType"
                  value={offerPromoType}
                  onChange={(e) =>
                    setOfferPromoType(
                      e.target.value === "NEW_BRAND_BONUS"
                        ? "NEW_BRAND_BONUS"
                        : "VOLUME_TIER"
                    )
                  }
                >
                  <option value="VOLUME_TIER">VOLUME_TIER</option>
                  <option value="NEW_BRAND_BONUS">NEW_BRAND_BONUS</option>
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                <div className="field">
                  <label htmlFor="offerMin">Trigger Qty</label>
                  <input
                    id="offerMin"
                    type="number"
                    required
                    value={offerTriggerQty}
                    onChange={(e) => setOfferTriggerQty(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="offerTarget">Promo Qty</label>
                  <input
                    id="offerTarget"
                    type="number"
                    required
                    value={offerTargetQty}
                    onChange={(e) => setOfferTargetQty(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="offerDisc">Discount %</label>
                  <input
                    id="offerDisc"
                    type="number"
                    required
                    value={offerDiscountPct}
                    onChange={(e) => setOfferDiscountPct(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="field">
                  <label htmlFor="offerBudget">Budget (AED)</label>
                  <input
                    id="offerBudget"
                    type="number"
                    value={offerBudget}
                    onChange={(e) => setOfferBudget(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="offerExpires">Valid Until</label>
                  <input
                    id="offerExpires"
                    type="date"
                    value={offerExpiresAt}
                    onChange={(e) => setOfferExpiresAt(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="offerPitch">Headline / Pitch Hint</label>
                <input
                  id="offerPitch"
                  type="text"
                  value={offerPitch}
                  onChange={(e) => setOfferPitch(e.target.value)}
                  placeholder="e.g. Buy 100 kg Sugar for 8% off"
                />
              </div>

              <button
                type="submit"
                className="btn-primary"
                disabled={savingOffer}
              >
                {savingOffer ? "Saving..." : "Save Offer & Version"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Version Snapshot Preview Modal */}
      {previewVersion && (
        <div
          className="cart-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewVersion(null);
          }}
        >
          <div
            className="card"
            style={{
              margin: "auto",
              width: "100%",
              maxWidth: 680,
              maxHeight: "85vh",
              overflowY: "auto",
            }}
          >
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  {previewVersion.entityType === "inventory"
                    ? "Inventory"
                    : "Offers"}{" "}
                  v{previewVersion.versionNumber} Snapshot
                </h2>
                <p className="card-subtitle">
                  {previewVersion.changeSummary} •{" "}
                  {new Date(previewVersion.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setPreviewVersion(null)}
              >
                ✕
              </button>
            </div>
            <pre
              style={{
                background: "var(--surface-muted)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: 12,
                fontSize: 12,
                overflowX: "auto",
                maxHeight: 380,
              }}
            >
              {JSON.stringify(previewVersion.snapshotJson, null, 2)}
            </pre>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setPreviewVersion(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  const target = previewVersion;
                  setPreviewVersion(null);
                  void handleRestoreVersion(target);
                }}
              >
                Restore This Version
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smart OCR Modal */}
      {ocrModalType && (
        <SmartOcrModal
          open={Boolean(ocrModalType)}
          entityType={ocrModalType}
          storeId={storeId}
          onClose={() => setOcrModalType(null)}
          onApproved={async ({ importedCount }) => {
            if (ocrModalType === "inventory") {
              await refreshInventory();
            } else {
              await refreshOffers();
            }
            await refreshVersions();
            setSuccessMsg(
              `Approved & saved ${importedCount} Smart OCR rows as a new version.`
            );
          }}
        />
      )}

      {/* Mobile Sticky Bottom Bar */}
      <nav className="mobile-bottom-bar" aria-label="Mobile Quick Navigation">
        <Link href="/store" className="mobile-bottom-item">
          <span>Voice</span>
        </Link>
        <button
          type="button"
          className={`mobile-bottom-item ${
            activeView === "materials" ? "mobile-bottom-item-active" : ""
          }`}
          onClick={() => setActiveView("materials")}
        >
          <span>Stock</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-item ${
            activeView === "offers" ? "mobile-bottom-item-active" : ""
          }`}
          onClick={() => setActiveView("offers")}
        >
          <span>Offers</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-item ${
            activeView === "orders" ? "mobile-bottom-item-active" : ""
          }`}
          onClick={() => setActiveView("orders")}
        >
          <span>Orders</span>
        </button>
      </nav>
    </GmailShell>
  );
}
