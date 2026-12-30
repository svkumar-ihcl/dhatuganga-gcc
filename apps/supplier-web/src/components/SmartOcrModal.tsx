"use client";

import { useState } from "react";
import { escapeCsvCell } from "@/lib/csvClient";

interface EditableOcrInventoryRow {
  selected: boolean;
  nameEn: string;
  brand: string;
  unitLabel: string;
  currentStockQty: number;
  unitPriceAed: number;
  avgDailySalesQty: number;
}

interface EditableOcrOfferRow {
  selected: boolean;
  skuName: string;
  promoType: "VOLUME_TIER" | "NEW_BRAND_BONUS";
  triggerMinQty: number;
  targetPromoQty: number;
  discountPct: number;
  pitchHintEn: string;
  expiresAt: string;
}

interface SmartOcrModalProps {
  open: boolean;
  entityType: "inventory" | "offers";
  storeId: string;
  onClose: () => void;
  onApproved: (result: { importedCount: number }) => Promise<void>;
}

export function SmartOcrModal({
  open,
  entityType,
  storeId,
  onClose,
  onApproved,
}: SmartOcrModalProps) {
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [versionNote, setVersionNote] = useState("");
  const [invRows, setInvRows] = useState<EditableOcrInventoryRow[]>([]);
  const [offerRows, setOfferRows] = useState<EditableOcrOfferRow[]>([]);

  if (!open) return null;

  async function handleFileSelected(file: File | null) {
    if (!file) return;
    setParsing(true);
    setErrorMsg(null);
    setInvRows([]);
    setOfferRows([]);

    try {
      const formData = new FormData();
      formData.append("type", entityType);
      formData.append("file", file);

      const res = await fetch("/api/admin/ocr", {
        method: "POST",
        body: formData,
      });

      const payload = (await res.json()) as {
        rows?: Array<Record<string, unknown>>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "OCR extraction failed.");
      }

      const raw = payload.rows ?? [];
      if (raw.length === 0) {
        setErrorMsg("No structured items detected in this image. Try a clearer photo.");
        return;
      }

      if (entityType === "offers") {
        setOfferRows(
          raw.map((r) => ({
            selected: true,
            skuName: String(r.skuName ?? ""),
            promoType:
              r.promoType === "NEW_BRAND_BONUS"
                ? "NEW_BRAND_BONUS"
                : "VOLUME_TIER",
            triggerMinQty: Number(r.triggerMinQty ?? 1),
            targetPromoQty: Number(r.targetPromoQty ?? 10),
            discountPct: Number(r.discountPct ?? 5),
            pitchHintEn: String(r.pitchHintEn ?? ""),
            expiresAt: String(r.expiresAt ?? ""),
          }))
        );
      } else {
        setInvRows(
          raw.map((r) => ({
            selected: true,
            nameEn: String(r.nameEn ?? ""),
            brand: String(r.brand ?? "Store Brand"),
            unitLabel: String(r.unitLabel ?? "unit"),
            currentStockQty: Number(r.currentStockQty ?? 0),
            unitPriceAed: Number(r.unitPriceAed ?? 0),
            avgDailySalesQty: Number(r.avgDailySalesQty ?? 1),
          }))
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "OCR failed.");
    } finally {
      setParsing(false);
    }
  }

  async function handleApproveAndSave() {
    setSaving(true);
    setErrorMsg(null);
    try {
      let csvText = "";
      if (entityType === "inventory") {
        const chosen = invRows.filter((r) => r.selected && r.nameEn.trim());
        if (chosen.length === 0) {
          throw new Error("Select at least one valid material row to save.");
        }
        const headers = [
          "name_en",
          "brand",
          "unit_label",
          "unit_price_aed",
          "current_stock_qty",
          "avg_daily_sales_qty",
        ];
        csvText = [
          headers.join(","),
          ...chosen.map((r) =>
            [
              r.nameEn,
              r.brand,
              r.unitLabel,
              r.unitPriceAed,
              r.currentStockQty,
              r.avgDailySalesQty,
            ]
              .map(escapeCsvCell)
              .join(",")
          ),
        ].join("\r\n");
      } else {
        const chosen = offerRows.filter((r) => r.selected && r.skuName.trim());
        if (chosen.length === 0) {
          throw new Error("Select at least one valid offer row to save.");
        }
        const headers = [
          "sku_name",
          "promo_type",
          "trigger_min_qty",
          "target_promo_qty",
          "discount_pct",
          "pitch_hint_en",
          "expires_at",
        ];
        csvText = [
          headers.join(","),
          ...chosen.map((r) =>
            [
              r.skuName,
              r.promoType,
              r.triggerMinQty,
              r.targetPromoQty,
              r.discountPct,
              r.pitchHintEn,
              r.expiresAt,
            ]
              .map(escapeCsvCell)
              .join(",")
          ),
        ].join("\r\n");
      }

      const res = await fetch("/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: entityType,
          storeId,
          source: "ocr",
          filename: `smart-ocr-${entityType}.json`,
          changeSummary:
            versionNote.trim() ||
            `Smart OCR approved ${entityType} scan`,
          csvText,
        }),
      });

      const payload = (await res.json()) as {
        importedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to save OCR rows.");
      }

      await onApproved({ importedCount: Number(payload.importedCount ?? 0) });
      setInvRows([]);
      setOfferRows([]);
      setVersionNote("");
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  const hasRows = invRows.length > 0 || offerRows.length > 0;

  return (
    <div
      className="cart-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Smart OCR Scanner"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="card"
        style={{
          margin: "auto",
          width: "100%",
          maxWidth: 820,
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 24px 48px rgba(15, 23, 42, 0.28)",
        }}
      >
        <div className="card-header">
          <div>
            <span className="brand-eyebrow">Gemini Vision • Smart OCR</span>
            <h2 className="card-title" style={{ marginTop: 6 }}>
              Scan {entityType === "offers" ? "Supplier Offers" : "Stock Sheet"}
            </h2>
            <p className="card-subtitle">
              Take a photo or upload an invoice/price list. Review and edit
              extracted rows before saving as a new version.
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={onClose}
            style={{ padding: "4px 10px", fontSize: 16 }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            marginBottom: 14,
          }}
        >
          <label className="btn-primary" style={{ cursor: "pointer" }}>
            Take Photo (Camera)
            <input
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: "none" }}
              disabled={parsing || saving}
              onChange={(e) =>
                void handleFileSelected(e.target.files?.[0] ?? null)
              }
            />
          </label>

          <label className="btn-ghost" style={{ cursor: "pointer", border: "1px solid var(--border)" }}>
            Upload Image
            <input
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              disabled={parsing || saving}
              onChange={(e) =>
                void handleFileSelected(e.target.files?.[0] ?? null)
              }
            />
          </label>
        </div>

        {parsing && (
          <div className="alert alert-success" style={{ marginBottom: 12 }}>
            Analyzing image with Gemini Vision...
          </div>
        )}

        {errorMsg && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>
            {errorMsg}
          </div>
        )}

        {invRows.length > 0 && (
          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Use</th>
                  <th>Material Name</th>
                  <th>Unit</th>
                  <th>Stock Qty</th>
                  <th>Unit AED</th>
                  <th>Daily Demand</th>
                </tr>
              </thead>
              <tbody>
                {invRows.map((row, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          setInvRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, selected: e.target.checked } : r
                            )
                          )
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={row.nameEn}
                        onChange={(e) =>
                          setInvRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, nameEn: e.target.value } : r
                            )
                          )
                        }
                        style={{ width: "100%", minWidth: 140 }}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={row.unitLabel}
                        onChange={(e) =>
                          setInvRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, unitLabel: e.target.value } : r
                            )
                          )
                        }
                        style={{ width: 70 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        value={row.currentStockQty}
                        onChange={(e) =>
                          setInvRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, currentStockQty: Number(e.target.value) }
                                : r
                            )
                          )
                        }
                        style={{ width: 80 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.01"
                        value={row.unitPriceAed}
                        onChange={(e) =>
                          setInvRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, unitPriceAed: Number(e.target.value) }
                                : r
                            )
                          )
                        }
                        style={{ width: 80 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.1"
                        value={row.avgDailySalesQty}
                        onChange={(e) =>
                          setInvRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, avgDailySalesQty: Number(e.target.value) }
                                : r
                            )
                          )
                        }
                        style={{ width: 80 }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {offerRows.length > 0 && (
          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Use</th>
                  <th>SKU Name</th>
                  <th>Min Qty</th>
                  <th>Target Qty</th>
                  <th>Discount %</th>
                  <th>Valid Until</th>
                </tr>
              </thead>
              <tbody>
                {offerRows.map((row, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          setOfferRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, selected: e.target.checked } : r
                            )
                          )
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={row.skuName}
                        onChange={(e) =>
                          setOfferRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, skuName: e.target.value } : r
                            )
                          )
                        }
                        style={{ width: "100%", minWidth: 140 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        value={row.triggerMinQty}
                        onChange={(e) =>
                          setOfferRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, triggerMinQty: Number(e.target.value) }
                                : r
                            )
                          )
                        }
                        style={{ width: 70 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        value={row.targetPromoQty}
                        onChange={(e) =>
                          setOfferRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, targetPromoQty: Number(e.target.value) }
                                : r
                            )
                          )
                        }
                        style={{ width: 70 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        value={row.discountPct}
                        onChange={(e) =>
                          setOfferRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, discountPct: Number(e.target.value) }
                                : r
                            )
                          )
                        }
                        style={{ width: 70 }}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={row.expiresAt}
                        placeholder="YYYY-MM-DD"
                        onChange={(e) =>
                          setOfferRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, expiresAt: e.target.value } : r
                            )
                          )
                        }
                        style={{ width: 110 }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {hasRows && (
          <div className="form-stack">
            <div className="field">
              <label htmlFor="ocrVersionNote">
                Version Note (optional)
              </label>
              <input
                id="ocrVersionNote"
                type="text"
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
                placeholder="e.g. Scanned morning supplier delivery sheet"
              />
            </div>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn-ghost"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={saving}
                onClick={handleApproveAndSave}
              >
                {saving
                  ? "Saving New Version..."
                  : "Approve & Save as New Version"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
