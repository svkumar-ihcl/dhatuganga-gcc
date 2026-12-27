"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { formatAed } from "@/lib/pricing";
import { GmailShell, type GmailNavItem } from "./GmailShell";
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
  const router = useRouter();
  const [activeView, setActiveView] = useState<"overview" | "orders" | "queue">(
    "orders"
  );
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
  ];

  return (
    <GmailShell
      brandTitle="Dhatuganga"
      brandSubtitle={storeName}
      navItems={navItems}
      activeView={activeView}
      onSelectView={(id) =>
        setActiveView(id as "overview" | "orders" | "queue")
      }
      headerRight={
        <>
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

      {/* View 3: Fulfillment Queue (Touch-friendly active orders) */}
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
    </GmailShell>
  );
}
