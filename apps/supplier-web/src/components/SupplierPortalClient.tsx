"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { SkuItem, VolumeTierPromotion } from "@/lib/catalog";
import { calculateTierPromotionImpact, formatAed } from "@/lib/pricing";
import type { StorageMode } from "@/lib/promotionsStore";

interface SupplierPortalClientProps {
  initialPromotions: VolumeTierPromotion[];
  skus: SkuItem[];
  initialStorageMode: StorageMode;
  initialStorageError?: string;
}

export function SupplierPortalClient({
  initialPromotions,
  skus,
  initialStorageMode,
  initialStorageError,
}: SupplierPortalClientProps) {
  const [skuList, setSkuList] = useState<SkuItem[]>(skus);
  const [promotions, setPromotions] =
    useState<VolumeTierPromotion[]>(initialPromotions);
  const [storageMode, setStorageMode] =
    useState<StorageMode>(initialStorageMode);
  const [filter, setFilter] = useState<"active" | "all">("active");

  const [supplierName, setSupplierName] = useState(
    "Al Khaleej Foods Distribution LLC"
  );
  const [targetSkuCode, setTargetSkuCode] = useState(
    skus[0]?.skuCode ?? "SUGAR-1KG"
  );
  const [triggerQty, setTriggerQty] = useState("80");
  const [promoQty, setPromoQty] = useState("100");
  const [discountPct, setDiscountPct] = useState("8");
  const [promoHeadline, setPromoHeadline] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const selectedSku = useMemo(
    () => skuList.find((item) => item.skuCode === targetSkuCode) ?? skuList[0],
    [skuList, targetSkuCode]
  );

  // Deterministic preview computed strictly via backend/shared TS pricing module (no LLM math).
  const preview = useMemo(() => {
    const parsedTrigger = Number(triggerQty);
    const parsedPromo = Number(promoQty);
    const parsedDiscount = Number(discountPct);

    if (
      !selectedSku ||
      !Number.isInteger(parsedTrigger) ||
      !Number.isInteger(parsedPromo) ||
      parsedTrigger <= 0 ||
      parsedPromo <= parsedTrigger ||
      !Number.isFinite(parsedDiscount) ||
      parsedDiscount <= 0 ||
      parsedDiscount > 50
    ) {
      return null;
    }

    return calculateTierPromotionImpact({
      unitPriceAed: selectedSku.unitPriceAed,
      triggerQty: parsedTrigger,
      promoQty: parsedPromo,
      discountPct: parsedDiscount,
    });
  }, [selectedSku, triggerQty, promoQty, discountPct]);

  const visiblePromotions = useMemo(() => {
    if (filter === "all") return promotions;
    return promotions.filter((promo) => promo.isActive);
  }, [promotions, filter]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierName,
          targetSkuCode,
          triggerQty: Number(triggerQty),
          promoQty: Number(promoQty),
          discountPct: Number(discountPct),
          promoHeadline: promoHeadline.trim() || undefined,
        }),
      });

      const payload = (await res.json()) as {
        promotion?: VolumeTierPromotion;
        storageMode?: StorageMode;
        error?: string;
      };

      if (!res.ok || !payload.promotion) {
        throw new Error(payload.error ?? "Could not save promotion.");
      }

      setPromotions((prev) => [payload.promotion!, ...prev]);
      if (payload.storageMode) {
        setStorageMode(payload.storageMode);
      }
      setPromoHeadline("");
      setSuccessMsg(
        `Created volume tier offer for ${payload.promotion.targetSkuCode}: ${payload.promotion.triggerQty} -> ${payload.promotion.promoQty} ${payload.promotion.unitLabel} (${payload.promotion.discountPct}% off).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to submit promotion."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(promo: VolumeTierPromotion) {
    setTogglingId(promo.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/promotions/${promo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !promo.isActive }),
      });

      const payload = (await res.json()) as {
        promotion?: VolumeTierPromotion;
        error?: string;
      };

      if (!res.ok || !payload.promotion) {
        throw new Error(payload.error ?? "Failed to update offer status.");
      }

      setPromotions((prev) =>
        prev.map((item) =>
          item.id === promo.id ? payload.promotion! : item
        )
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update offer status."
      );
    } finally {
      setTogglingId(null);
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
        body: JSON.stringify({ csvText }),
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        upsertedCount?: number;
        skus?: SkuItem[];
        error?: string;
      };

      if (!res.ok || !payload.ok) {
        throw new Error(payload.error ?? "Bulk CSV upload failed.");
      }

      if (payload.skus && payload.skus.length > 0) {
        setSkuList(payload.skus);
      }

      setSuccessMsg(
        `Bulk CSV uploaded: ${payload.upsertedCount ?? 0} SKUs & 1-month warehouse stock quantities synced to Supabase.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to upload SKU CSV."
      );
    } finally {
      setUploadingCsv(false);
    }
  }

  function handleDownloadSampleCsv() {
    const sample = [
      "barcode,name_en,name_ar,brand,category,unit_label,base_unit_price_aed,warehouse_stock_qty,supplier_name,is_new_launch",
      "6291000100036,Indian Basmati Rice 5kg,أرز بسمتي هندي ٥ كغ,Gulf Harvest,Staples,bag,34.00,3200,Gulf Harvest Trading LLC,false",
      "6291000100050,Mineral Water 24x500ml Case,مياه معدنية ٢٤×٥٠٠ مل,Al Ain,Beverages,case,11.50,8000,Al Ain Beverage Distributors,false",
      "6291000200019,Authentic Garam Masala 100g (Box of 20),بهارات غارام ماسالا ١٠٠ غرام,Sahyadri Heritage,Spices,box,42.00,600,Gulf Harvest Trading LLC,true",
    ].join("\n");

    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "gcc-baqala-skus-sample.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const activeCount = promotions.filter((p) => p.isActive).length;

  return (
    <div className="portal-shell">
      <header className="topbar">
        <div>
          <span className="brand-eyebrow">GCC Baqala Network • Supplier Portal</span>
          <h1>Volume Tier Promotions</h1>
          <p>
            Fund volume step-up discounts for Dubai, Abu Dhabi &amp; GCC baqalas.
            When a store orders the Trigger Qty, the voice agent quotes your
            Promo Qty upsell using deterministic AED + 5% UAE VAT pricing.
          </p>
        </div>

        <div className="compliance-strip">
          <Link href="/" className="nav-link nav-link-active">
            Supplier Portal
          </Link>
          <Link href="/store" className="nav-link">
            Baqala Store &amp; AI Sim
          </Link>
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
            Sample CSV
          </button>
          <span className="pill pill-green">Currency: AED</span>
          <span className="pill pill-green">UAE VAT: 5%</span>
          <span
            className={`pill ${storageMode === "supabase" ? "pill-green" : ""}`}
            title={initialStorageError ?? undefined}
          >
            Store: {storageMode === "supabase" ? "Supabase Live" : "Local Seed"}
          </span>
        </div>
      </header>

      {storageMode === "memory" && initialStorageError && (
        <div className="alert alert-error" style={{ marginBottom: 18 }}>
          <strong>Supabase Live fallback active:</strong> {initialStorageError}
        </div>
      )}

      <main className="grid-layout">
        {/* Left column: Create Volume Tier Promotion */}
        <section className="card" aria-label="Create Volume Tier Promotion">
          <div className="card-header">
            <div>
              <h2 className="card-title">Create Volume Tier Promotion</h2>
              <p className="card-subtitle">
                Define the SKU threshold and supplier-funded tier discount.
              </p>
            </div>
          </div>

          <form className="form-stack" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="supplierName">FMCG Distributor / Supplier</label>
              <input
                id="supplierName"
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="e.g. Al Khaleej Foods Distribution LLC"
              />
            </div>

            <div className="field">
              <label htmlFor="targetSkuCode">Target SKU</label>
              <select
                id="targetSkuCode"
                value={targetSkuCode}
                onChange={(e) => setTargetSkuCode(e.target.value)}
              >
                {skuList.map((sku) => (
                  <option key={sku.id ?? sku.skuCode} value={sku.skuCode}>
                    {sku.skuCode} — {sku.brand} {sku.name} (
                    {formatAed(sku.unitPriceAed)}/{sku.unitLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-row-2">
              <div className="field">
                <label htmlFor="triggerQty">
                  Trigger Qty ({selectedSku?.unitLabel ?? "units"})
                </label>
                <input
                  id="triggerQty"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={triggerQty}
                  onChange={(e) => setTriggerQty(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="promoQty">
                  Promo Qty ({selectedSku?.unitLabel ?? "units"})
                </label>
                <input
                  id="promoQty"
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
                <label htmlFor="discountPct">Supplier Discount (%)</label>
                <input
                  id="discountPct"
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
                <label htmlFor="promoHeadline">Promo Headline (optional)</label>
                <input
                  id="promoHeadline"
                  type="text"
                  value={promoHeadline}
                  onChange={(e) => setPromoHeadline(e.target.value)}
                  placeholder="Auto-generated if blank"
                />
              </div>
            </div>

            {preview ? (
              <div className="preview-box">
                <h3>Deterministic AED &amp; 5% UAE VAT Preview</h3>
                <div className="preview-grid">
                  <div className="preview-col">
                    <div className="preview-label">
                      Trigger ({preview.baselineTriggerOrder.qty}{" "}
                      {selectedSku?.unitLabel})
                    </div>
                    <div className="preview-line">
                      <span>Subtotal</span>
                      <strong>
                        {formatAed(preview.baselineTriggerOrder.netSubtotalAed)}
                      </strong>
                    </div>
                    <div className="preview-line">
                      <span>5% VAT</span>
                      <strong>
                        {formatAed(preview.baselineTriggerOrder.vatAed)}
                      </strong>
                    </div>
                    <div className="preview-total">
                      <span>Total</span>
                      <span>
                        {formatAed(preview.baselineTriggerOrder.totalAed)}
                      </span>
                    </div>
                  </div>

                  <div className="preview-col preview-col-highlight">
                    <div className="preview-label">
                      Promo ({preview.promoTierOrder.qty}{" "}
                      {selectedSku?.unitLabel} • {preview.promoTierOrder.discountPct}% off)
                    </div>
                    <div className="preview-line">
                      <span>Supplier Rebate</span>
                      <strong>
                        -{formatAed(preview.promoTierOrder.discountAed)}
                      </strong>
                    </div>
                    <div className="preview-line">
                      <span>Net + 5% VAT</span>
                      <strong>
                        {formatAed(preview.promoTierOrder.netSubtotalAed)} +{" "}
                        {formatAed(preview.promoTierOrder.vatAed)}
                      </strong>
                    </div>
                    <div className="preview-total">
                      <span>Total</span>
                      <span>
                        {formatAed(preview.promoTierOrder.totalAed)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="alert alert-error">
                Enter a Promo Qty greater than Trigger Qty and Discount %
                between 0.5 and 50 to preview AED pricing.
              </div>
            )}

            {errorMsg && <div className="alert alert-error">{errorMsg}</div>}
            {successMsg && (
              <div className="alert alert-success">{successMsg}</div>
            )}

            <button
              className="btn-primary"
              type="submit"
              disabled={submitting || !preview}
            >
              {submitting ? "Publishing Offer..." : "Publish Volume Tier Offer"}
            </button>
          </form>
        </section>

        {/* Right column: Active Offers */}
        <section className="card" aria-label="Active Volume Tier Offers">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                Supplier Offers ({activeCount} Active)
              </h2>
              <p className="card-subtitle">
                Live offers surfaced to Gemini Live voice agents during baqala
                replenishment calls.
              </p>
            </div>

            <div className="filter-tabs" role="tablist">
              <button
                type="button"
                className={`filter-tab ${
                  filter === "active" ? "filter-tab-active" : ""
                }`}
                onClick={() => setFilter("active")}
              >
                Active ({activeCount})
              </button>
              <button
                type="button"
                className={`filter-tab ${
                  filter === "all" ? "filter-tab-active" : ""
                }`}
                onClick={() => setFilter("all")}
              >
                All ({promotions.length})
              </button>
            </div>
          </div>

          <div className="offer-list">
            {visiblePromotions.length === 0 ? (
              <p className="card-subtitle">
                No offers match this filter. Publish a new Volume Tier
                Promotion on the left.
              </p>
            ) : (
              visiblePromotions.map((promo) => {
                const impact = calculateTierPromotionImpact({
                  unitPriceAed: promo.unitPriceAed,
                  triggerQty: promo.triggerQty,
                  promoQty: promo.promoQty,
                  discountPct: promo.discountPct,
                });

                return (
                  <article
                    key={promo.id}
                    className={`offer-card ${
                      promo.isActive ? "" : "offer-card-paused"
                    }`}
                  >
                    <div className="offer-top">
                      <div>
                        <div className="offer-sku">
                          {promo.targetSkuCode} • {formatAed(promo.unitPriceAed)}/
                          {promo.unitLabel}
                        </div>
                        <h3 className="offer-title">{promo.targetSkuName}</h3>
                        <div className="offer-supplier">
                          {promo.supplierName} — {promo.promoHeadline}
                        </div>
                      </div>

                      <div className="offer-actions">
                        <span
                          className={`status-badge ${
                            promo.isActive ? "status-active" : "status-paused"
                          }`}
                        >
                          {promo.isActive ? "Active" : "Paused"}
                        </span>
                        <button
                          type="button"
                          className="btn-ghost"
                          disabled={togglingId === promo.id}
                          onClick={() => handleToggleActive(promo)}
                        >
                          {togglingId === promo.id
                            ? "..."
                            : promo.isActive
                            ? "Pause"
                            : "Activate"}
                        </button>
                      </div>
                    </div>

                    <div className="offer-metrics">
                      <div className="metric-item">
                        <span>Tier Step-Up</span>
                        <strong>
                          {promo.triggerQty} -&gt; {promo.promoQty}{" "}
                          {promo.unitLabel}
                        </strong>
                      </div>
                      <div className="metric-item">
                        <span>Discount</span>
                        <strong>
                          {promo.discountPct}% (
                          {formatAed(impact.supplierDiscountFundedAed)})
                        </strong>
                      </div>
                      <div className="metric-item">
                        <span>Effective Unit</span>
                        <strong>
                          {formatAed(impact.promoTierOrder.effectiveUnitPriceAed)}/
                          {promo.unitLabel}
                        </strong>
                      </div>
                      <div className="metric-item">
                        <span>Promo Total (incl. 5% VAT)</span>
                        <strong>
                          {formatAed(impact.promoTierOrder.totalAed)}
                        </strong>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
