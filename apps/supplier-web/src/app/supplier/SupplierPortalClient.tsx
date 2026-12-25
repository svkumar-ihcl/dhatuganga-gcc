"use client";

import { useMemo, useRef, useState } from "react";
import { PortalNav } from "@/components/PortalNav";
import type { SessionUser } from "@/lib/auth";
import { PROMO_TYPES, type PromoType } from "@/lib/catalog";
import { calculateTierPromotionImpact, formatAed } from "@/lib/pricing";
import type {
  SupplierDashboardData,
  SupplierPromotionItem,
  SupplierSkuRow,
} from "@/lib/supplierService";
import type { SupplierWishlistDemandGroup } from "@/lib/wishlistService";

type SupplierTab =
  | "overview"
  | "create"
  | "offers"
  | "orders"
  | "catalog"
  | "wishlist";

export function SupplierPortalClient({
  initialDashboard,
  sessionUser,
}: {
  initialDashboard: SupplierDashboardData;
  sessionUser: SessionUser;
}) {
  const [dashboard, setDashboard] =
    useState<SupplierDashboardData>(initialDashboard);
  const [activeTab, setActiveTab] = useState<SupplierTab>("overview");
  const [switchingSupplier, setSwitchingSupplier] = useState(false);

  // Create Promotion form state
  const [targetSkuId, setTargetSkuId] = useState(
    initialDashboard.skus[0]?.id ?? ""
  );
  const [promoType, setPromoType] = useState<PromoType>(PROMO_TYPES.VOLUME_TIER);
  const [triggerQty, setTriggerQty] = useState("30");
  const [promoQty, setPromoQty] = useState("50");
  const [discountPct, setDiscountPct] = useState("10");
  const [budgetAed, setBudgetAed] = useState("5000");
  const [promoHeadline, setPromoHeadline] = useState("");
  const [submittingPromo, setSubmittingPromo] = useState(false);

  // Active Offers filter
  const [offerFilter, setOfferFilter] = useState<"active" | "paused" | "all">(
    "active"
  );
  const [togglingOfferId, setTogglingOfferId] = useState<string | null>(null);

  // Store Orders filter
  const [orderFilter, setOrderFilter] = useState<
    "all" | "active" | "historical"
  >("all");
  const [orderSearch, setOrderSearch] = useState("");

  // Bulk CSV Upload & Wishlist Demand
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [notifyingGroupKey, setNotifyingGroupKey] = useState<string | null>(
    null
  );
  const [restockingSkuId, setRestockingSkuId] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Shared feedback
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedSku = useMemo(
    () =>
      dashboard.skus.find((s) => s.id === targetSkuId) ?? dashboard.skus[0],
    [dashboard.skus, targetSkuId]
  );

  const preview = useMemo(() => {
    const tQty = Number(triggerQty);
    const pQty = Number(promoQty);
    const disc = Number(discountPct);
    if (
      !selectedSku ||
      !Number.isInteger(tQty) ||
      !Number.isInteger(pQty) ||
      tQty <= 0 ||
      pQty <= tQty ||
      !Number.isFinite(disc) ||
      disc <= 0 ||
      disc > 50
    ) {
      return null;
    }
    return calculateTierPromotionImpact({
      unitPriceAed: selectedSku.unitPriceAed,
      triggerQty: tQty,
      promoQty: pQty,
      discountPct: disc,
    });
  }, [selectedSku, triggerQty, promoQty, discountPct]);

  const filteredOffers = useMemo(() => {
    if (offerFilter === "active") {
      return dashboard.promotions.filter((p) => p.active);
    }
    if (offerFilter === "paused") {
      return dashboard.promotions.filter((p) => !p.active);
    }
    return dashboard.promotions;
  }, [dashboard.promotions, offerFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return dashboard.orders.filter((order) => {
      if (orderFilter === "active" && order.isHistorical) return false;
      if (orderFilter === "historical" && !order.isHistorical) return false;
      if (!q) return true;
      return (
        `#${order.storeOrderNumber}`.includes(q) ||
        String(order.storeOrderNumber).includes(q) ||
        order.storeName.toLowerCase().includes(q) ||
        order.emirate.toLowerCase().includes(q)
      );
    });
  }, [dashboard.orders, orderFilter, orderSearch]);

  const maxSkuRevenue = useMemo(
    () =>
      Math.max(
        1,
        ...dashboard.topSkus.map((s) => s.revenueExclVatAed)
      ),
    [dashboard.topSkus]
  );

  async function handleSwitchSupplier(nextSupplierId: string) {
    setSwitchingSupplier(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(
        `/api/supplier/dashboard?supplierId=${encodeURIComponent(
          nextSupplierId
        )}`
      );
      if (!res.ok) {
        const p = (await res.json()) as { error?: string };
        throw new Error(p.error ?? "Failed to switch supplier.");
      }
      const nextDash = (await res.json()) as SupplierDashboardData;
      setDashboard(nextDash);
      setTargetSkuId(nextDash.skus[0]?.id ?? "");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to switch supplier."
      );
    } finally {
      setSwitchingSupplier(false);
    }
  }

  async function handleCreatePromotion(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSku) return;

    setSubmittingPromo(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: dashboard.supplier.id,
          targetSkuId: selectedSku.id,
          promoType,
          triggerQty: Number(triggerQty),
          promoQty: Number(promoQty),
          discountPct: Number(discountPct),
          budgetAed: Number(budgetAed),
          promoHeadline: promoHeadline.trim() || undefined,
        }),
      });

      const payload = (await res.json()) as {
        promotion?: SupplierPromotionItem;
        error?: string;
      };
      if (!res.ok || !payload.promotion) {
        throw new Error(payload.error ?? "Failed to create promotion.");
      }

      setDashboard((prev) => ({
        ...prev,
        promotions: [payload.promotion!, ...prev.promotions],
      }));
      setPromoHeadline("");
      setSuccessMsg(
        `Published ${payload.promotion.promoType} offer for ${payload.promotion.skuName}.`
      );
      setActiveTab("offers");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to publish promotion."
      );
    } finally {
      setSubmittingPromo(false);
    }
  }

  async function handleToggleOffer(offer: SupplierPromotionItem) {
    setTogglingOfferId(offer.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/promotions/${offer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isActive: !offer.active,
          supplierId: dashboard.supplier.id,
        }),
      });
      const payload = (await res.json()) as {
        promotion?: { id: string; active: boolean };
        error?: string;
      };
      if (!res.ok || !payload.promotion) {
        throw new Error(payload.error ?? "Failed to update offer status.");
      }

      setDashboard((prev) => ({
        ...prev,
        promotions: prev.promotions.map((p) =>
          p.id === offer.id ? { ...p, active: payload.promotion!.active } : p
        ),
      }));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to toggle offer."
      );
    } finally {
      setTogglingOfferId(null);
    }
  }

  async function handleCsvSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadingCsv(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const csvText = await file.text();
      const res = await fetch("/api/skus/bulk-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csvText,
          supplierId: dashboard.supplier.id,
        }),
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        upsertedCount?: number;
        skus?: SupplierSkuRow[];
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error ?? "Bulk CSV upload failed.");
      }

      if (payload.skus) {
        setDashboard((prev) => ({
          ...prev,
          skus: payload.skus!,
        }));
      }
      setSuccessMsg(
        `Bulk CSV synced ${payload.upsertedCount ?? 0} SKUs for ${dashboard.supplier.companyName}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to upload CSV."
      );
    } finally {
      setUploadingCsv(false);
    }
  }

  function handleDownloadSampleCsv() {
    const sample = [
      "barcode,name_en,name_ar,brand,category,unit_label,base_unit_price_aed,warehouse_stock_qty,is_new_launch",
      `6291000880011,${dashboard.supplier.companyName.split(" ")[0]} Premium Item 1kg,صنف ممتاز ١ كغ,${dashboard.supplier.companyName.split(" ")[0]},Staples,box,25.00,1200,false`,
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "supplier-skus-sample.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleExportDispatchCsv() {
    const header = [
      "Order #",
      "Store Name",
      "Area",
      "Emirate",
      "Channel",
      "Fulfillment Status",
      "Items",
      "Net Excl VAT AED",
      "5% UAE VAT AED",
      "Total Incl VAT AED",
      "Created At",
    ].join(",");

    const lines = filteredOrders.map((o) =>
      [
        `#${o.storeOrderNumber}`,
        `"${o.storeName.replace(/"/g, '""')}"`,
        `"${o.area}"`,
        `"${o.emirate}"`,
        o.sourceChannel,
        o.fulfillmentStatus,
        `"${o.items.map((i) => `${i.qty} ${i.unitLabel} ${i.skuName}`).join("; ")}"`,
        o.supplierNetExclVatAed.toFixed(2),
        o.supplierVatAed.toFixed(2),
        o.supplierTotalInclVatAed.toFixed(2),
        o.createdAt,
      ].join(",")
    );

    const csv = [header, ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dispatch-orders-${dashboard.supplier.id.slice(0, 8)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleMarkBackInStock(group: SupplierWishlistDemandGroup) {
    setNotifyingGroupKey(group.groupKey);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/wishlist/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wishlistIds: group.wishlistIds,
          supplierId: dashboard.supplier.id,
        }),
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        updatedCount?: number;
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error ?? "Failed to notify wishlist stores.");
      }

      setDashboard((prev) => ({
        ...prev,
        wishlistDemand: prev.wishlistDemand.map((g) =>
          g.groupKey === group.groupKey ? { ...g, hasBackInStock: true } : g
        ),
      }));
      setSuccessMsg(
        `Marked "${group.requestedItemName}" Back in Stock and queued ${payload.updatedCount ?? group.wishlistIds.length} Call/WhatsApp notifications.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to notify stores."
      );
    } finally {
      setNotifyingGroupKey(null);
    }
  }

  async function handleQuickRestock(sku: SupplierSkuRow, addQty: number) {
    setRestockingSkuId(sku.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const nextStock = sku.warehouseStockQty + addQty;
      const res = await fetch(`/api/supplier/skus/${sku.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          warehouseStockQty: nextStock,
          supplierId: dashboard.supplier.id,
        }),
      });
      const payload = (await res.json()) as {
        sku?: { id: string; warehouse_stock_qty: number };
        flaggedWishlistsCount?: number;
        error?: string;
      };
      if (!res.ok || !payload.sku) {
        throw new Error(payload.error ?? "Failed to update stock.");
      }

      setDashboard((prev) => ({
        ...prev,
        skus: prev.skus.map((s) =>
          s.id === sku.id
            ? { ...s, warehouseStockQty: payload.sku!.warehouse_stock_qty }
            : s
        ),
      }));
      setSuccessMsg(
        `Updated ${sku.nameEn} warehouse stock to ${payload.sku.warehouse_stock_qty} ${sku.unitLabel}.${
          payload.flaggedWishlistsCount
            ? ` Auto-flagged ${payload.flaggedWishlistsCount} matching wishlist request(s) Back in Stock.`
            : ""
        }`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to restock SKU."
      );
    } finally {
      setRestockingSkuId(null);
    }
  }

  const activeOffersCount = dashboard.promotions.filter((p) => p.active).length;

  return (
    <div className="portal-shell">
      {/* Top Supplier Identity Header */}
      <header className="topbar">
        <div>
          <span className="brand-eyebrow">
            Supplier &amp; Wholesaler Portal • Tenant Scoped
          </span>
          <h1>{dashboard.supplier.companyName}</h1>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              marginTop: 6,
              fontSize: 13,
              color: "var(--text-muted)",
            }}
          >
            <span>
              TRN: <strong>{dashboard.supplier.trnNumber ?? "UAE Registered"}</strong>
            </span>
            <span>•</span>
            <span>
              Phone: <strong>{dashboard.supplier.contactPhone}</strong>
            </span>
            <span>•</span>
            <span>
              Promo Wallet:{" "}
              <strong>{formatAed(dashboard.supplier.walletBalanceAed)}</strong>
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-end" }}>
          <PortalNav activePath="/supplier" sessionUser={sessionUser} />

          {sessionUser.role === "superadmin" &&
            dashboard.allSuppliers.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <label
                  htmlFor="superadminSupplierSelect"
                  style={{ fontSize: 12, fontWeight: 700 }}
                >
                  Viewing Supplier:
                </label>
                <select
                  id="superadminSupplierSelect"
                  value={dashboard.supplier.id}
                  disabled={switchingSupplier}
                  onChange={(e) => handleSwitchSupplier(e.target.value)}
                  style={{
                    padding: "6px 10px",
                    borderRadius: 8,
                    border: "1px solid var(--border)",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {dashboard.allSuppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.companyName}
                    </option>
                  ))}
                </select>
              </div>
            )}
        </div>
      </header>

      {/* Multi-Navigation Sub-Header Tabs */}
      <div className="exec-tabs" role="tablist">
        <button
          type="button"
          className={`exec-tab ${
            activeTab === "overview" ? "exec-tab-active" : ""
          }`}
          onClick={() => setActiveTab("overview")}
        >
          Overview &amp; Analytics
        </button>
        <button
          type="button"
          className={`exec-tab ${
            activeTab === "create" ? "exec-tab-active" : ""
          }`}
          onClick={() => setActiveTab("create")}
        >
          Create Promotion
        </button>
        <button
          type="button"
          className={`exec-tab ${
            activeTab === "offers" ? "exec-tab-active" : ""
          }`}
          onClick={() => setActiveTab("offers")}
        >
          Active Offers ({activeOffersCount})
        </button>
        <button
          type="button"
          className={`exec-tab ${
            activeTab === "orders" ? "exec-tab-active" : ""
          }`}
          onClick={() => setActiveTab("orders")}
        >
          Store Orders ({dashboard.kpis.totalOrdersCount})
        </button>
        <button
          type="button"
          className={`exec-tab ${
            activeTab === "catalog" ? "exec-tab-active" : ""
          }`}
          onClick={() => setActiveTab("catalog")}
        >
          Catalog &amp; Stock ({dashboard.skus.length})
        </button>
        <button
          type="button"
          className={`exec-tab ${
            activeTab === "wishlist" ? "exec-tab-active" : ""
          }`}
          onClick={() => setActiveTab("wishlist")}
        >
          Wishlist Demand ({dashboard.wishlistDemand.length})
        </button>
      </div>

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

      {/* TAB 1: OVERVIEW & ANALYTICS */}
      {activeTab === "overview" && (
        <div>
          <section className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Wholesale Revenue (Incl. 5% VAT)</div>
              <div className="kpi-value">
                {formatAed(dashboard.kpis.revenueInclVatAed)}
              </div>
              <div className="kpi-sub">
                Excl. VAT: {formatAed(dashboard.kpis.revenueExclVatAed)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Active Store Buyers</div>
              <div className="kpi-value">{dashboard.kpis.uniqueStoresCount}</div>
              <div className="kpi-sub">Unique baqala stores served</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Active vs. Delivered Orders</div>
              <div className="kpi-value">
                {dashboard.kpis.activeOrdersCount} Active
              </div>
              <div className="kpi-sub">
                {dashboard.kpis.historicalOrdersCount} Historical / Delivered
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Promo Wallet Balance</div>
              <div className="kpi-value">
                {formatAed(dashboard.kpis.walletBalanceAed)}
              </div>
              <div className="kpi-sub">
                {activeOffersCount} live offers running
              </div>
            </div>
          </section>

          <div className="exec-grid-2">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Store Buyers Breakdown</h2>
                  <p className="card-subtitle">
                    Baqalas ordering your SKUs across the GCC network.
                  </p>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Baqala Store</th>
                      <th>Location</th>
                      <th>Orders</th>
                      <th>Revenue (Incl. VAT)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.storeBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ color: "var(--text-muted)" }}>
                          No store orders recorded for this supplier yet.
                        </td>
                      </tr>
                    ) : (
                      dashboard.storeBreakdown.map((sb) => (
                        <tr key={sb.storeId}>
                          <td>
                            <strong>{sb.storeName}</strong>
                          </td>
                          <td>
                            {sb.area ? `${sb.area}, ` : ""}
                            {sb.emirate}
                          </td>
                          <td>{sb.ordersCount}</td>
                          <td>
                            <strong>{formatAed(sb.revenueInclVatAed)}</strong>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Top Moving SKUs</h2>
                  <p className="card-subtitle">
                    Net AED movement &amp; remaining warehouse stock.
                  </p>
                </div>
              </div>
              {dashboard.topSkus.length === 0 ? (
                <p className="card-subtitle">No SKUs in this supplier catalog.</p>
              ) : (
                dashboard.topSkus.slice(0, 6).map((sku) => {
                  const pct = Math.max(
                    sku.revenueExclVatAed > 0 ? 6 : 0,
                    Math.round((sku.revenueExclVatAed / maxSkuRevenue) * 100)
                  );
                  return (
                    <div key={sku.skuId} className="share-row">
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 12,
                        }}
                      >
                        <strong>
                          {sku.nameEn} ({sku.unitsSold} {sku.unitLabel})
                        </strong>
                        <span>
                          {formatAed(sku.revenueExclVatAed)} • Stock:{" "}
                          {sku.warehouseStockQty}
                        </span>
                      </div>
                      <div className="share-track">
                        <div
                          className="share-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: CREATE PROMOTION */}
      {activeTab === "create" && (
        <section className="card" style={{ maxWidth: 760 }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">
                Create Volume Tier or New Launch Promotion
              </h2>
              <p className="card-subtitle">
                Select exclusively from {dashboard.supplier.companyName}&apos;s
                SKUs. Deterministic AED + 5% UAE VAT preview updates live.
              </p>
            </div>
          </div>

          {dashboard.skus.length === 0 ? (
            <div className="alert alert-error">
              This supplier has no SKUs yet. Upload SKUs in the{" "}
              <strong>Catalog &amp; Stock</strong> tab first.
            </div>
          ) : (
            <form className="form-stack" onSubmit={handleCreatePromotion}>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="promoTypeSelect">Promotion Type</label>
                  <select
                    id="promoTypeSelect"
                    value={promoType}
                    onChange={(e) => setPromoType(e.target.value as PromoType)}
                  >
                    <option value={PROMO_TYPES.VOLUME_TIER}>
                      VOLUME_TIER (Step-Up Rebate)
                    </option>
                    <option value={PROMO_TYPES.NEW_BRAND_BONUS}>
                      NEW_BRAND_BONUS (Cross-Sell Launch)
                    </option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="targetSkuSelect">Target Supplier SKU</label>
                  <select
                    id="targetSkuSelect"
                    value={selectedSku?.id ?? ""}
                    onChange={(e) => setTargetSkuId(e.target.value)}
                  >
                    {dashboard.skus.map((sku) => (
                      <option key={sku.id} value={sku.id}>
                        {sku.brand} {sku.nameEn} ({formatAed(sku.unitPriceAed)}/
                        {sku.unitLabel})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="triggerQtyInput">
                    Trigger Qty ({selectedSku?.unitLabel})
                  </label>
                  <input
                    id="triggerQtyInput"
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={triggerQty}
                    onChange={(e) => setTriggerQty(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="promoQtyInput">
                    Promo Qty ({selectedSku?.unitLabel})
                  </label>
                  <input
                    id="promoQtyInput"
                    type="number"
                    min={2}
                    step={1}
                    required
                    value={promoQty}
                    onChange={(e) => setPromoQty(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="discountPctInput">Discount (%)</label>
                  <input
                    id="discountPctInput"
                    type="number"
                    min={0.5}
                    max={50}
                    step={0.5}
                    required
                    value={discountPct}
                    onChange={(e) => setDiscountPct(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="budgetInput">Promo Budget (AED)</label>
                  <input
                    id="budgetInput"
                    type="number"
                    min={100}
                    step={100}
                    required
                    value={budgetAed}
                    onChange={(e) => setBudgetAed(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="headlineInput">
                  Custom Pitch Hint (optional)
                </label>
                <input
                  id="headlineInput"
                  type="text"
                  value={promoHeadline}
                  onChange={(e) => setPromoHeadline(e.target.value)}
                  placeholder="Auto-generated if left blank"
                />
              </div>

              {preview && selectedSku && (
                <div className="preview-box">
                  <h3>Deterministic AED &amp; 5% UAE VAT + Voice AI Pitch</h3>
                  <div className="preview-grid">
                    <div className="preview-col">
                      <div className="preview-label">
                        Trigger ({preview.baselineTriggerOrder.qty}{" "}
                        {selectedSku.unitLabel})
                      </div>
                      <div className="preview-total">
                        <span>Total incl. VAT</span>
                        <span>
                          {formatAed(preview.baselineTriggerOrder.totalAed)}
                        </span>
                      </div>
                    </div>
                    <div className="preview-col preview-col-highlight">
                      <div className="preview-label">
                        Promo ({preview.promoTierOrder.qty}{" "}
                        {selectedSku.unitLabel} • {discountPct}% off)
                      </div>
                      <div className="preview-total">
                        <span>Total incl. VAT</span>
                        <span>{formatAed(preview.promoTierOrder.totalAed)}</span>
                      </div>
                    </div>
                  </div>
                  <div
                    style={{
                      marginTop: 10,
                      fontSize: 12,
                      color: "var(--text)",
                    }}
                  >
                    <strong>Voice AI Hinglish Pitch Preview:</strong>{" "}
                    &ldquo;Bhai, agar aap {preview.baselineTriggerOrder.qty} ki
                    jagah {preview.promoTierOrder.qty} {selectedSku.unitLabel}{" "}
                    {selectedSku.nameEn} lete hain toh {discountPct}% supplier
                    discount milega, total{" "}
                    {formatAed(preview.promoTierOrder.totalAed)} including 5%
                    VAT.&rdquo;
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="btn-primary"
                disabled={submittingPromo || !preview}
              >
                {submittingPromo
                  ? "Publishing Promotion..."
                  : "Publish Supplier Promotion"}
              </button>
            </form>
          )}
        </section>
      )}

      {/* TAB 3: ACTIVE OFFERS */}
      {activeTab === "offers" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 className="card-title">
                Supplier Offers ({filteredOffers.length})
              </h2>
              <p className="card-subtitle">
                Scoped exclusively to {dashboard.supplier.companyName}.
              </p>
            </div>

            <div className="filter-tabs" role="tablist">
              {(["active", "paused", "all"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`filter-tab ${
                    offerFilter === f ? "filter-tab-active" : ""
                  }`}
                  onClick={() => setOfferFilter(f)}
                >
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="offer-list">
            {filteredOffers.length === 0 ? (
              <p className="card-subtitle">No offers match this filter.</p>
            ) : (
              filteredOffers.map((offer) => (
                <article
                  key={offer.id}
                  className={`offer-card ${
                    offer.active ? "" : "offer-card-paused"
                  }`}
                >
                  <div className="offer-top">
                    <div>
                      <div className="offer-sku">
                        {offer.promoType} • {offer.brand} •{" "}
                        {formatAed(offer.unitPriceAed)}/{offer.unitLabel}
                      </div>
                      <h3 className="offer-title">{offer.skuName}</h3>
                      <div className="offer-supplier">{offer.pitchHintEn}</div>
                    </div>

                    <div className="offer-actions">
                      <span
                        className={`status-badge ${
                          offer.active ? "status-active" : "status-paused"
                        }`}
                      >
                        {offer.active ? "Active" : "Paused"}
                      </span>
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={togglingOfferId === offer.id}
                        onClick={() => handleToggleOffer(offer)}
                      >
                        {togglingOfferId === offer.id
                          ? "..."
                          : offer.active
                          ? "Pause"
                          : "Activate"}
                      </button>
                    </div>
                  </div>

                  <div className="offer-metrics">
                    <div className="metric-item">
                      <span>Slab</span>
                      <strong>
                        {offer.triggerMinQty} → {offer.targetPromoQty}{" "}
                        {offer.unitLabel}
                      </strong>
                    </div>
                    <div className="metric-item">
                      <span>Discount</span>
                      <strong>{offer.discountPct}% off</strong>
                    </div>
                    <div className="metric-item">
                      <span>Budget Remaining</span>
                      <strong>{formatAed(offer.budgetRemainingAed)}</strong>
                    </div>
                    <div className="metric-item">
                      <span>Platform Fee</span>
                      <strong>{offer.platformCommissionPct}%</strong>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 4: STORE ORDERS */}
      {activeTab === "orders" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 className="card-title">
                Cross-Store Orders ({filteredOrders.length})
              </h2>
              <p className="card-subtitle">
                Every baqala order containing {dashboard.supplier.companyName}
                &apos;s SKUs.
              </p>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search Store or #1001..."
                style={{
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              />
              <button
                type="button"
                className="btn-inline"
                onClick={handleExportDispatchCsv}
              >
                Export Dispatch CSV
              </button>
            </div>
          </div>

          <div className="filter-tabs" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className={`filter-tab ${
                orderFilter === "all" ? "filter-tab-active" : ""
              }`}
              onClick={() => setOrderFilter("all")}
            >
              All Orders ({dashboard.orders.length})
            </button>
            <button
              type="button"
              className={`filter-tab ${
                orderFilter === "active" ? "filter-tab-active" : ""
              }`}
              onClick={() => setOrderFilter("active")}
            >
              Active ({dashboard.kpis.activeOrdersCount})
            </button>
            <button
              type="button"
              className={`filter-tab ${
                orderFilter === "historical" ? "filter-tab-active" : ""
              }`}
              onClick={() => setOrderFilter("historical")}
            >
              Historical ({dashboard.kpis.historicalOrdersCount})
            </button>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Baqala Store</th>
                  <th>Supplier SKUs Ordered</th>
                  <th>Subtotal + 5% VAT</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ color: "var(--text-muted)" }}>
                      No orders match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => (
                    <tr key={o.orderId}>
                      <td>
                        <strong>#{o.storeOrderNumber}</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          {o.sourceChannel}
                        </div>
                      </td>
                      <td>
                        <strong>{o.storeName}</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          {o.area ? `${o.area}, ` : ""}
                          {o.emirate}
                        </div>
                      </td>
                      <td>
                        {o.items.map((it) => (
                          <div key={it.id}>
                            <strong>
                              {it.qty} {it.unitLabel}
                            </strong>{" "}
                            {it.skuName}
                          </div>
                        ))}
                      </td>
                      <td>
                        <strong>{formatAed(o.supplierTotalInclVatAed)}</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          Net: {formatAed(o.supplierNetExclVatAed)} • VAT:{" "}
                          {formatAed(o.supplierVatAed)}
                        </div>
                      </td>
                      <td>
                        <span className="status-badge status-active">
                          {o.fulfillmentStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 5: CATALOG & STOCK */}
      {activeTab === "catalog" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 className="card-title">
                Supplier Catalog &amp; Warehouse Stock ({dashboard.skus.length})
              </h2>
              <p className="card-subtitle">
                Upload CSV SKUs to sync directly into{" "}
                {dashboard.supplier.companyName}&apos;s catalog.
              </p>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                style={{ display: "none" }}
                onChange={handleCsvSelected}
              />
              <button
                type="button"
                className="btn-inline"
                disabled={uploadingCsv}
                onClick={() => csvInputRef.current?.click()}
              >
                {uploadingCsv ? "Uploading CSV..." : "Bulk CSV Upload"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={handleDownloadSampleCsv}
              >
                Download Sample CSV
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Barcode</th>
                  <th>Product (EN / AR)</th>
                  <th>Category</th>
                  <th>Base Price (AED)</th>
                  <th>Warehouse Stock</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.skus.map((sku) => (
                  <tr key={sku.id}>
                    <td>
                      <code>{sku.barcode || "—"}</code>
                    </td>
                    <td>
                      <strong>
                        {sku.brand} {sku.nameEn}
                      </strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {sku.nameAr}
                      </div>
                    </td>
                    <td>{sku.category}</td>
                    <td>
                      <strong>
                        {formatAed(sku.unitPriceAed)}/{sku.unitLabel}
                      </strong>
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        {sku.warehouseStockQty < 100 ? (
                          <span className="badge-low">
                            Low: {sku.warehouseStockQty} {sku.unitLabel}
                          </span>
                        ) : (
                          <span className="badge-ok">
                            {sku.warehouseStockQty} {sku.unitLabel}
                          </span>
                        )}
                        <button
                          type="button"
                          className="btn-ghost"
                          disabled={restockingSkuId === sku.id}
                          onClick={() => handleQuickRestock(sku, 500)}
                        >
                          {restockingSkuId === sku.id ? "..." : "+500 Restock"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 6: WISHLIST DEMAND */}
      {activeTab === "wishlist" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 className="card-title">
                Wishlist Demand ({dashboard.wishlistDemand.length} Items •{" "}
                {dashboard.wishlistWaitingStores} Stores Waiting)
              </h2>
              <p className="card-subtitle">
                Unmet baqala demand matching {dashboard.supplier.companyName} or
                unmatched GCC market requests.
              </p>
            </div>
          </div>

          {!dashboard.wishlistTableReady && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              Run <code>supabase/migrations/20261226_add_wishlist.sql</code> in
              Supabase SQL Editor to activate persistent wishlist demand.
            </div>
          )}

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Requested Item</th>
                  <th>Total Requested Qty</th>
                  <th>Stores Waiting</th>
                  <th>Notify Preference</th>
                  <th>Status &amp; Action</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.wishlistDemand.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ color: "var(--text-muted)" }}>
                      No open wishlist demand right now.
                    </td>
                  </tr>
                ) : (
                  dashboard.wishlistDemand.map((group) => (
                    <tr key={group.groupKey}>
                      <td>
                        <strong>{group.requestedItemName}</strong>
                        {!group.supplierId && (
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            Unmatched Market Demand
                          </div>
                        )}
                      </td>
                      <td>
                        <strong>
                          {group.totalRequestedQty} {group.unit}
                        </strong>
                      </td>
                      <td>{group.waitingStoresCount} store(s)</td>
                      <td>{group.notifyChannels.join(", ")}</td>
                      <td>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <span
                            className={
                              group.hasBackInStock ? "badge-ok" : "badge-low"
                            }
                          >
                            {group.hasBackInStock
                              ? "Back in Stock"
                              : "Waiting"}
                          </span>
                          <button
                            type="button"
                            className="btn-inline"
                            disabled={notifyingGroupKey === group.groupKey}
                            onClick={() => handleMarkBackInStock(group)}
                          >
                            {notifyingGroupKey === group.groupKey
                              ? "Notifying..."
                              : "Mark Back in Stock & Notify"}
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
    </div>
  );
}
