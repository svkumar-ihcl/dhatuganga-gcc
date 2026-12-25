"use client";

import { useMemo, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { formatAed } from "@/lib/pricing";
import { PortalNav } from "./PortalNav";
import { MyWishlistCard } from "./MyWishlistCard";
import type { StoreWishlistItem } from "@/lib/wishlistService";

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
}: {
  sessionUser: SessionUser;
  storeId: string;
  storeName: string;
  storeMeta: string;
  initialKpis: AdminKpis;
  initialOrders: AdminOrderRow[];
  initialWishlist?: StoreWishlistItem[];
  wishlistTableReady?: boolean;
}) {
  const [orders, setOrders] = useState<AdminOrderRow[]>(initialOrders);
  const [wishlistItems, setWishlistItems] =
    useState<StoreWishlistItem[]>(initialWishlist);
  const [kpis, setKpis] = useState<AdminKpis>(initialKpis);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  return (
    <div className="portal-shell">
      <header className="topbar">
        <div>
          <span className="brand-eyebrow">
            Store Owner Portal • {storeName}
          </span>
          <h1>Orders &amp; Fulfillment</h1>
          <p>{storeMeta}</p>
        </div>

        <PortalNav activePath="/admin" sessionUser={sessionUser} />
      </header>

      {/* KPI Cards */}
      <section className="kpi-grid" aria-label="Store KPIs">
        <div className="kpi-card">
          <div className="kpi-label">Total Orders</div>
          <div className="kpi-value">{kpis.totalOrders}</div>
          <div className="kpi-sub">Sequential #1001+</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Revenue (Incl. 5% VAT)</div>
          <div className="kpi-value">{formatAed(kpis.revenueInclVatAed)}</div>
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

      {errorMsg && (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          {errorMsg}
        </div>
      )}

      {/* Searchable, Filterable Orders Table */}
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

      {storeId && (
        <div style={{ marginTop: 20 }}>
          <MyWishlistCard
            storeId={storeId}
            items={wishlistItems}
            tableReady={wishlistTableReady}
            onItemsChange={setWishlistItems}
          />
        </div>
      )}
    </div>
  );
}
