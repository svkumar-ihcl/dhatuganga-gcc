"use client";

import { useState } from "react";
import type {
  NotifyChannel,
  StoreWishlistItem,
  WishlistStatus,
} from "@/lib/wishlistService";

const STATUS_BADGE: Record<
  WishlistStatus,
  { label: string; className: string }
> = {
  open: { label: "Waiting", className: "badge-low" },
  back_in_stock: { label: "Available Now", className: "badge-ok" },
  notified: { label: "Notified", className: "badge-cross-sell" },
  ordered: { label: "Ordered", className: "badge-ok" },
  cancelled: { label: "Cancelled", className: "pill" },
};

const CHANNEL_LABELS: Record<NotifyChannel, string> = {
  call: "Voice Call",
  whatsapp: "WhatsApp",
  both: "Call + WhatsApp",
};

export function MyWishlistCard({
  storeId,
  items,
  tableReady,
  onItemsChange,
}: {
  storeId: string;
  items: StoreWishlistItem[];
  tableReady: boolean;
  onItemsChange: (next: StoreWishlistItem[]) => void;
}) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [itemName, setItemName] = useState("");
  const [qty, setQty] = useState("20");
  const [unit, setUnit] = useState("kg");
  const [notifyChannel, setNotifyChannel] = useState<NotifyChannel>("both");
  const [saving, setSaving] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleAddWishlist(e: React.FormEvent) {
    e.preventDefault();
    if (!itemName.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          requestedItemName: itemName.trim(),
          requestedQty: Number(qty),
          unit: unit.trim() || "units",
          notifyChannel,
        }),
      });
      const payload = (await res.json()) as {
        item?: StoreWishlistItem;
        error?: string;
      };
      if (!res.ok || !payload.item) {
        throw new Error(payload.error ?? "Failed to add wishlist item.");
      }

      onItemsChange([payload.item, ...items]);
      setItemName("");
      setQty("20");
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not save wishlist item."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel(id: string) {
    setCancellingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/wishlist", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: "cancelled" }),
      });
      const payload = (await res.json()) as {
        item?: StoreWishlistItem;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to cancel wishlist item.");
      }
      onItemsChange(items.filter((i) => i.id !== id));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to cancel item."
      );
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <section className="card" aria-label="My Wishlist">
      <div className="card-header" style={{ flexWrap: "wrap" }}>
        <div>
          <h2 className="card-title">My Wishlist ({items.length})</h2>
          <p className="card-subtitle">
            Out-of-stock or unmet demand saved for automatic Call / WhatsApp
            alerts.
          </p>
        </div>

        <button
          type="button"
          className="btn-inline"
          onClick={() => setShowAddForm((prev) => !prev)}
        >
          {showAddForm ? "Close" : "+ Add to Wishlist"}
        </button>
      </div>

      {!tableReady && (
        <div className="alert alert-error" style={{ marginBottom: 10 }}>
          Run <code>supabase/migrations/20261226_add_wishlist.sql</code> in
          Supabase SQL Editor to activate persistent wishlist storage.
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleAddWishlist}
          className="preview-box"
          style={{ marginBottom: 12 }}
        >
          <div className="form-stack">
            <div className="field">
              <label htmlFor="wlItemName">Requested Item Name</label>
              <input
                id="wlItemName"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g. Kashmiri Saffron 50g or Basmati Rice 5kg"
              />
            </div>

            <div className="form-row-2">
              <div className="field">
                <label htmlFor="wlQty">Requested Qty</label>
                <input
                  id="wlQty"
                  type="number"
                  min={1}
                  step="any"
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="wlUnit">Unit</label>
                <input
                  id="wlUnit"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="kg, box, carton"
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="wlChannel">Notify Channel</label>
              <select
                id="wlChannel"
                value={notifyChannel}
                onChange={(e) =>
                  setNotifyChannel(e.target.value as NotifyChannel)
                }
              >
                <option value="both">Call + WhatsApp</option>
                <option value="whatsapp">WhatsApp Only</option>
                <option value="call">Voice Call Only</option>
              </select>
            </div>

            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : "Save to Wishlist"}
            </button>
          </div>
        </form>
      )}

      {errorMsg && (
        <div className="alert alert-error" style={{ marginBottom: 10 }}>
          {errorMsg}
        </div>
      )}

      {items.length === 0 ? (
        <p className="card-subtitle">
          No active wishlist items. Ask the Voice AI for any out-of-stock item or
          click <strong>+ Add to Wishlist</strong>.
        </p>
      ) : (
        <div className="form-stack">
          {items.map((w) => {
            const badge = STATUS_BADGE[w.status] ?? STATUS_BADGE.open;
            return (
              <div key={w.id} className="inv-row">
                <div style={{ flex: "1 1 200px" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <strong>{w.requestedItemName}</strong>
                    <span className={badge.className}>{badge.label}</span>
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--text-muted)",
                      marginTop: 4,
                    }}
                  >
                    Qty: <strong>{w.requestedQty} {w.unit}</strong> • Notify:{" "}
                    {CHANNEL_LABELS[w.notifyChannel]}
                  </div>
                </div>

                {w.status !== "cancelled" && w.status !== "ordered" && (
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={cancellingId === w.id}
                    onClick={() => handleCancel(w.id)}
                  >
                    {cancellingId === w.id ? "..." : "Cancel"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
