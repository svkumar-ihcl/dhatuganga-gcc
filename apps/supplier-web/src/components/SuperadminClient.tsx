"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { formatAed } from "@/lib/pricing";
import type { SuperadminOverviewData } from "@/lib/superadminService";
import { evaluateTdraCompliance } from "@/lib/tdra";
import { PortalNav } from "./PortalNav";

export interface SuperadminStoreRow {
  id: string;
  name: string;
  owner_name: string | null;
  emirate: string;
  area: string | null;
  phone_e164: string;
  preferred_language: string;
  voice_opt_in: boolean;
  next_order_number: number;
}

export interface SuperadminUserRow {
  id: string;
  email: string;
  full_name: string;
  phone_e164: string | null;
  role: string;
  store_id: string | null;
  supplier_id: string | null;
  preferred_code_switch: string;
  active: boolean;
  created_at: string;
  stores: SuperadminStoreRow | SuperadminStoreRow[] | null;
}

function unwrapStore(
  val: SuperadminStoreRow | SuperadminStoreRow[] | null
): SuperadminStoreRow | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

type ActiveTab = "overview" | "directory" | "controls";

export function SuperadminClient({
  sessionUser,
  initialOverview,
}: {
  sessionUser: SessionUser;
  initialOverview: SuperadminOverviewData;
}) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [overview, setOverview] =
    useState<SuperadminOverviewData>(initialOverview);
  const [users, setUsers] = useState<SuperadminUserRow[]>(
    initialOverview.users
  );
  const [stores] = useState<SuperadminStoreRow[]>(initialOverview.stores);
  const [refreshing, setRefreshing] = useState(false);

  // Directory filters
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<
    "all" | "store_owner" | "supplier" | "superadmin"
  >("all");

  // Platform controls state
  const [globalAutoUpsell, setGlobalAutoUpsell] = useState(true);
  const tdraClockStatus = useMemo(
    () =>
      evaluateTdraCompliance({
        storeName: "Dhatuganga Global Network",
        voiceOptIn: true,
      }),
    []
  );

  // CRUD Modal state
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<
    "create" | SuperadminUserRow | null
  >(null);
  const [saving, setSaving] = useState(false);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phoneE164, setPhoneE164] = useState("+97150");
  const [role, setRole] = useState<"store_owner" | "superadmin" | "supplier">(
    "store_owner"
  );
  const [preferredCodeSwitch, setPreferredCodeSwitch] = useState("hinglish");
  const [storeId, setStoreId] = useState("");
  const [storeName, setStoreName] = useState("");
  const [emirate, setEmirate] = useState("Dubai");
  const [area, setArea] = useState("Deira");
  const [startingOrderNumber, setStartingOrderNumber] = useState("1001");

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      const linked = unwrapStore(u.stores);
      return (
        u.email.toLowerCase().includes(q) ||
        u.full_name.toLowerCase().includes(q) ||
        (linked?.name ?? "").toLowerCase().includes(q) ||
        (linked?.emirate ?? "").toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, roleFilter]);

  const maxDailyGmv = useMemo(
    () =>
      Math.max(
        1,
        ...overview.dailyTrend.map((d) => d.gmvInclVatAed)
      ),
    [overview.dailyTrend]
  );

  async function refreshOverview() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/superadmin/overview");
      if (!res.ok) return;
      const next = (await res.json()) as SuperadminOverviewData;
      setOverview(next);
      setUsers(next.users);
    } finally {
      setRefreshing(false);
    }
  }

  function handleExportFinancialCsv() {
    const header = [
      "Order #",
      "Store",
      "Emirate",
      "Channel",
      "Fulfillment",
      "Subtotal AED",
      "Discount AED",
      "5% UAE VAT AED",
      "Total AED",
      "Platform Commission AED",
      "Created At",
    ].join(",");

    const lines = overview.recentOrders.map((o) =>
      [
        `#${o.storeOrderNumber}`,
        `"${o.storeName.replace(/"/g, '""')}"`,
        `"${o.emirate}"`,
        o.sourceChannel,
        o.fulfillmentStatus,
        o.subtotalAed.toFixed(2),
        o.discountAed.toFixed(2),
        o.vatAed.toFixed(2),
        o.totalAed.toFixed(2),
        o.platformCommissionAed.toFixed(2),
        o.createdAt,
      ].join(",")
    );

    const csv = [header, ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dhatuganga-financial-vat-report.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function openCreateModal() {
    setModalMode("create");
    setEmail("");
    setFullName("");
    setPhoneE164("+97150");
    setRole("store_owner");
    setPreferredCodeSwitch("hinglish");
    setStoreId("");
    setStoreName("");
    setEmirate("Dubai");
    setArea("Deira");
    setStartingOrderNumber("1001");
    setErrorMsg(null);
  }

  function openEditModal(user: SuperadminUserRow) {
    const linked = unwrapStore(user.stores);
    setModalMode(user);
    setEmail(user.email);
    setFullName(user.full_name);
    setPhoneE164(user.phone_e164 ?? linked?.phone_e164 ?? "+97150");
    setRole(
      user.role === "superadmin"
        ? "superadmin"
        : user.role === "supplier"
        ? "supplier"
        : "store_owner"
    );
    setPreferredCodeSwitch(user.preferred_code_switch || "hinglish");
    setStoreId(user.store_id ?? "");
    setStoreName(linked?.name ?? "");
    setEmirate(linked?.emirate ?? "Dubai");
    setArea(linked?.area ?? "Deira");
    setStartingOrderNumber(String(linked?.next_order_number ?? 1001));
    setErrorMsg(null);
  }

  async function reloadUsers() {
    const res = await fetch("/api/superadmin/users");
    if (!res.ok) return;
    const payload = (await res.json()) as { users?: SuperadminUserRow[] };
    if (payload.users) {
      setUsers(payload.users);
    }
  }

  async function handleSaveModal(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (modalMode === "create") {
        const res = await fetch("/api/superadmin/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            fullName,
            phoneE164,
            role,
            preferredCodeSwitch,
            storeId: storeId || undefined,
            storeName: storeName || undefined,
            emirate,
            area,
            startingOrderNumber: Number(startingOrderNumber),
          }),
        });
        const payload = (await res.json()) as {
          user?: SuperadminUserRow;
          error?: string;
        };
        if (!res.ok || !payload.user) {
          throw new Error(payload.error ?? "Failed to create user.");
        }
        await reloadUsers();
        setSuccessMsg(`Created ${payload.user.email} (${payload.user.role}).`);
        setModalMode(null);
      } else if (modalMode) {
        const res = await fetch(`/api/superadmin/users/${modalMode.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            fullName,
            phoneE164,
            role,
            preferredCodeSwitch,
            storeId: role === "store_owner" ? storeId || null : null,
            storeName: storeName || undefined,
            emirate,
            area,
            startingOrderNumber: Number(startingOrderNumber),
          }),
        });
        const payload = (await res.json()) as {
          user?: SuperadminUserRow;
          error?: string;
        };
        if (!res.ok || !payload.user) {
          throw new Error(payload.error ?? "Failed to update user.");
        }
        await reloadUsers();
        setSuccessMsg(`Updated ${payload.user.email}.`);
        setModalMode(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(user: SuperadminUserRow) {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/superadmin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !user.active }),
      });
      if (!res.ok) {
        const p = (await res.json()) as { error?: string };
        throw new Error(p.error ?? "Failed to update status.");
      }
      await reloadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed.");
    }
  }

  async function handleDelete(user: SuperadminUserRow) {
    if (!window.confirm(`Delete user ${user.email}?`)) return;
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/superadmin/users/${user.id}`, {
        method: "DELETE",
      });
      const payload = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error ?? "Delete failed.");
      }
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setSuccessMsg(`Deleted ${user.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  return (
    <div className="portal-shell">
      <header className="topbar">
        <div>
          <span className="brand-eyebrow">
            Dhatuganga GCC • CEO Executive Command Center
          </span>
          <h1>Network Telemetry, Finance &amp; Multi-Tenant RBAC</h1>
          <p>
            Live GMV, 5% UAE VAT, supplier promo burn, warehouse stock risk, and
            full CRUD for `app_users` &amp; `stores`.
          </p>
        </div>

        <PortalNav activePath="/superadmin" sessionUser={sessionUser} />
      </header>

      {/* Executive Tabs */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div className="exec-tabs" role="tablist">
          <button
            type="button"
            className={`exec-tab ${
              activeTab === "overview" ? "exec-tab-active" : ""
            }`}
            onClick={() => setActiveTab("overview")}
          >
            Executive Overview (CEO View)
          </button>
          <button
            type="button"
            className={`exec-tab ${
              activeTab === "directory" ? "exec-tab-active" : ""
            }`}
            onClick={() => setActiveTab("directory")}
          >
            Users &amp; Stores Directory ({users.length})
          </button>
          <button
            type="button"
            className={`exec-tab ${
              activeTab === "controls" ? "exec-tab-active" : ""
            }`}
            onClick={() => setActiveTab("controls")}
          >
            AI Voice &amp; Platform Controls
          </button>
        </div>

        <button
          type="button"
          className="btn-ghost"
          disabled={refreshing}
          onClick={refreshOverview}
        >
          {refreshing ? "Refreshing..." : "Refresh Live Telemetry"}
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

      {/* TAB 1: EXECUTIVE OVERVIEW (CEO VIEW) */}
      {activeTab === "overview" && (
        <div>
          {/* 4 High-Impact KPI Cards */}
          <section className="kpi-grid" aria-label="Executive KPIs">
            <div className="kpi-card">
              <div className="kpi-label">Network GMV (Incl. 5% VAT)</div>
              <div className="kpi-value">
                {formatAed(overview.kpis.totalGmvInclVatAed)}
              </div>
              <div className="kpi-sub">
                Excl. VAT: {formatAed(overview.kpis.totalGmvExclVatAed)}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Platform Commission</div>
              <div className="kpi-value">
                {formatAed(overview.kpis.platformCommissionAed)}
              </div>
              <div className="kpi-sub">
                5% UAE VAT: {formatAed(overview.kpis.totalVatAed)}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Total Orders &amp; AOV</div>
              <div className="kpi-value">{overview.kpis.totalOrders}</div>
              <div className="kpi-sub">
                AOV: {formatAed(overview.kpis.aovInclVatAed)}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Voice AI Share &amp; Network</div>
              <div className="kpi-value">
                {overview.kpis.voiceAiSharePct}% Voice AI
              </div>
              <div className="kpi-sub">
                {overview.kpis.activeStoresCount} Stores •{" "}
                {overview.kpis.activeSuppliersCount} Suppliers
              </div>
            </div>
          </section>

          {/* Daily GMV Trend + Emirate / Code-Switch Breakdown */}
          <div className="exec-grid-2">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">14-Day Daily GMV Trend (GST)</h2>
                  <p className="card-subtitle">
                    Daily order volume &amp; AED GMV (incl. 5% VAT).
                  </p>
                </div>
              </div>

              <div className="trend-bars">
                {overview.dailyTrend.map((pt) => {
                  const pct = Math.max(
                    4,
                    Math.round((pt.gmvInclVatAed / maxDailyGmv) * 100)
                  );
                  return (
                    <div
                      key={pt.dateKey}
                      className="trend-col"
                      title={`${pt.label}: ${formatAed(pt.gmvInclVatAed)} (${
                        pt.ordersCount
                      } orders)`}
                    >
                      <div
                        className="trend-bar"
                        style={{
                          height: pt.gmvInclVatAed > 0 ? `${pct}%` : "4px",
                          opacity: pt.gmvInclVatAed > 0 ? 1 : 0.25,
                        }}
                      />
                      <span className="trend-label">
                        {pt.label.split(" ")[1]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">
                    Emirate &amp; Code-Switch Breakdown
                  </h2>
                  <p className="card-subtitle">
                    GMV distribution by UAE Emirate and Voice AI language.
                  </p>
                </div>
              </div>

              {overview.emirateBreakdown.map((em) => (
                <div key={em.emirate} className="share-row">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 13,
                    }}
                  >
                    <strong>
                      {em.emirate} ({em.ordersCount} orders)
                    </strong>
                    <span>
                      {formatAed(em.gmvInclVatAed)} ({em.sharePct}%)
                    </span>
                  </div>
                  <div className="share-track">
                    <div
                      className="share-fill"
                      style={{ width: `${em.sharePct}%` }}
                    />
                  </div>
                </div>
              ))}

              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: "1px solid var(--border)",
                }}
              >
                {overview.languageBreakdown.map((lg) => (
                  <div key={lg.codeSwitch} className="share-row">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 12,
                      }}
                    >
                      <span>{lg.label}</span>
                      <strong>
                        {formatAed(lg.gmvInclVatAed)} ({lg.sharePct}%)
                      </strong>
                    </div>
                    <div className="share-track">
                      <div
                        className="share-fill"
                        style={{
                          width: `${lg.sharePct}%`,
                          background: "#0f766e",
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Top SKUs & Promo Burn */}
          <div className="exec-grid-2">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">
                    Top Selling SKUs &amp; Warehouse Stock
                  </h2>
                  <p className="card-subtitle">
                    Units sold, net GMV AED, and warehouse stock alerts (&lt; 100
                    units).
                  </p>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Sold</th>
                      <th>GMV (AED)</th>
                      <th>Warehouse Stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.topSkus.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ color: "var(--text-muted)" }}>
                          No SKU sales recorded yet.
                        </td>
                      </tr>
                    ) : (
                      overview.topSkus.map((sku) => (
                        <tr key={sku.skuId}>
                          <td>
                            <strong>{sku.nameEn}</strong>
                            <div
                              style={{
                                fontSize: 11,
                                color: "var(--text-muted)",
                              }}
                            >
                              {sku.brand}
                            </div>
                          </td>
                          <td>
                            {sku.unitsSold} {sku.unitLabel}
                          </td>
                          <td>
                            <strong>{formatAed(sku.gmvAed)}</strong>
                          </td>
                          <td>
                            {sku.isLowWarehouseStock ? (
                              <span className="badge-low">
                                Low: {sku.warehouseStockQty} {sku.unitLabel}
                              </span>
                            ) : (
                              <span className="badge-ok">
                                {sku.warehouseStockQty} {sku.unitLabel}
                              </span>
                            )}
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
                  <h2 className="card-title">Supplier Promo Budget &amp; Burn</h2>
                  <p className="card-subtitle">
                    Active volume-tier &amp; new-brand rebates funded by
                    wholesalers.
                  </p>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Promo &amp; Supplier</th>
                      <th>Tier</th>
                      <th>Discount / Comm.</th>
                      <th>Budget Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.promoBurn.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.skuName}</strong>
                          <div
                            style={{ fontSize: 11, color: "var(--text-muted)" }}
                          >
                            {p.supplierName} • {p.promoType}
                          </div>
                        </td>
                        <td>
                          {p.triggerMinQty} → {p.targetPromoQty}
                        </td>
                        <td>
                          {p.discountPct}% off • {p.platformCommissionPct}% fee
                        </td>
                        <td>
                          <strong>{formatAed(p.budgetRemainingAed)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Global Recent Orders + CSV Export */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  Global Recent Orders ({overview.recentOrders.length})
                </h2>
                <p className="card-subtitle">
                  Cross-store order stream with sequential #1001+ numbers and 5%
                  UAE VAT.
                </p>
              </div>
              <button
                type="button"
                className="btn-inline"
                onClick={handleExportFinancialCsv}
              >
                Export Financial &amp; 5% VAT CSV
              </button>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Store &amp; Emirate</th>
                    <th>Channel</th>
                    <th>Fulfillment</th>
                    <th>Total (Incl. 5% VAT)</th>
                    <th>Commission</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.recentOrders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <strong>#{o.storeOrderNumber}</strong>
                      </td>
                      <td>
                        <strong>{o.storeName}</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          {o.emirate}
                        </div>
                      </td>
                      <td>
                        <span className="pill">{o.sourceChannel}</span>
                      </td>
                      <td>{o.fulfillmentStatus}</td>
                      <td>
                        <strong>{formatAed(o.totalAed)}</strong>
                        <div
                          style={{ fontSize: 11, color: "var(--text-muted)" }}
                        >
                          VAT: {formatAed(o.vatAed)}
                        </div>
                      </td>
                      <td>{formatAed(o.platformCommissionAed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: USERS & STORES DIRECTORY (CRUD) */}
      {activeTab === "directory" && (
        <section className="card">
          <div className="card-header" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 className="card-title">
                Users &amp; Stores Directory ({filteredUsers.length})
              </h2>
              <p className="card-subtitle">
                Full CRUD for `app_users` and linked `stores` with role
                filtering.
              </p>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user, store, emirate..."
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
                onClick={openCreateModal}
              >
                + Create User &amp; Store
              </button>
            </div>
          </div>

          <div
            className="filter-tabs"
            style={{ marginBottom: 14 }}
            role="tablist"
          >
            {(
              [
                ["all", "All"],
                ["store_owner", "Store Owners"],
                ["supplier", "Suppliers"],
                ["superadmin", "Superadmins"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`filter-tab ${
                  roleFilter === val ? "filter-tab-active" : ""
                }`}
                onClick={() => setRoleFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Linked Baqala Store</th>
                  <th>Phone &amp; Language</th>
                  <th>Next Order #</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const linkedStore = unwrapStore(u.stores);
                  return (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.full_name}</strong>
                        <div
                          style={{ fontSize: 12, color: "var(--text-muted)" }}
                        >
                          {u.email}
                        </div>
                      </td>
                      <td>
                        <span className="pill">{u.role}</span>
                      </td>
                      <td>
                        {linkedStore ? (
                          <>
                            <strong>{linkedStore.name}</strong>
                            <div
                              style={{
                                fontSize: 12,
                                color: "var(--text-muted)",
                              }}
                            >
                              {linkedStore.area}, {linkedStore.emirate}
                            </div>
                          </>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>
                            Global / Partner
                          </span>
                        )}
                      </td>
                      <td>
                        <div>
                          {u.phone_e164 ?? linkedStore?.phone_e164 ?? "—"}
                        </div>
                        <div
                          style={{ fontSize: 12, color: "var(--text-muted)" }}
                        >
                          {u.preferred_code_switch}
                        </div>
                      </td>
                      <td>
                        {linkedStore
                          ? `#${linkedStore.next_order_number}`
                          : "—"}
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            u.active ? "status-active" : "status-paused"
                          }`}
                        >
                          {u.active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div
                          style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
                        >
                          {linkedStore && (
                            <Link
                              href={`/admin?storeId=${linkedStore.id}`}
                              className="nav-link"
                            >
                              Inspect Store Admin
                            </Link>
                          )}
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => openEditModal(u)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => handleToggleActive(u)}
                          >
                            {u.active ? "Deactivate" : "Activate"}
                          </button>
                          {u.id !== sessionUser.userId && (
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => handleDelete(u)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: AI VOICE & PLATFORM CONTROLS */}
      {activeTab === "controls" && (
        <div className="exec-grid-2">
          <section className="card">
            <h2 className="card-title">UAE TDRA &amp; Voice AI Guardrails</h2>
            <p className="card-subtitle" style={{ marginBottom: 14 }}>
              Real-time Gulf Standard Time (UTC+4) compliance and voice agent
              defaults.
            </p>

            <div
              className={`alert ${
                tdraClockStatus.allowed ? "alert-success" : "alert-error"
              }`}
              style={{ marginBottom: 14 }}
            >
              {tdraClockStatus.reason}
            </div>

            <div className="preview-box">
              <div className="preview-line">
                <span>Default Greeting Mode</span>
                <strong>Bilingual Hindi + Arabic + English</strong>
              </div>
              <div className="preview-line">
                <span>Spoken Text Sanitizer</span>
                <strong>Active (Zero Symbols / Zero UUIDs)</strong>
              </div>
              <div className="preview-line">
                <span>Pricing Authority</span>
                <strong>Deterministic Backend Integer Fils (5% VAT)</strong>
              </div>
              <div style={{ marginTop: 10 }}>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={globalAutoUpsell}
                    onChange={(e) => setGlobalAutoUpsell(e.target.checked)}
                  />
                  Global Voice AI Auto-Upsell Pitching (
                  {globalAutoUpsell ? "Enabled" : "Paused"})
                </label>
              </div>
            </div>
          </section>

          <section className="card">
            <h2 className="card-title">Quick Workspace Launchpad</h2>
            <p className="card-subtitle" style={{ marginBottom: 14 }}>
              Superadmin has cross-portal access to test Store Replenishment,
              Wholesaler Promotions, and Store Admin.
            </p>

            <div className="form-stack">
              <Link
                href="/store"
                className="btn-primary"
                style={{ textAlign: "center", textDecoration: "none" }}
              >
                Test Voice AI &amp; Store Replenishment (/store)
              </Link>
              <Link
                href="/supplier"
                className="nav-link"
                style={{ textAlign: "center", padding: "10px 14px" }}
              >
                Open Wholesaler &amp; Bulk CSV Portal (/supplier)
              </Link>
              <Link
                href="/admin"
                className="nav-link"
                style={{ textAlign: "center", padding: "10px 14px" }}
              >
                Open Store Owner Admin (/admin)
              </Link>
            </div>
          </section>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalMode && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="card-header">
              <h2 className="card-title">
                {modalMode === "create"
                  ? "Create User & Store"
                  : `Edit ${modalMode.email}`}
              </h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setModalMode(null)}
              >
                Close
              </button>
            </div>

            <form className="form-stack" onSubmit={handleSaveModal}>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="uName">Full Name</label>
                  <input
                    id="uName"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="uEmail">Email</label>
                  <input
                    id="uEmail"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="uRole">Role</label>
                  <select
                    id="uRole"
                    value={role}
                    onChange={(e) =>
                      setRole(
                        e.target.value as
                          | "store_owner"
                          | "superadmin"
                          | "supplier"
                      )
                    }
                  >
                    <option value="store_owner">store_owner</option>
                    <option value="supplier">supplier</option>
                    <option value="superadmin">superadmin</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="uPhone">Phone (E.164)</label>
                  <input
                    id="uPhone"
                    required
                    value={phoneE164}
                    onChange={(e) => setPhoneE164(e.target.value)}
                    placeholder="+971501234567"
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="uCodeSwitch">
                  Preferred Code-Switch Language
                </label>
                <select
                  id="uCodeSwitch"
                  value={preferredCodeSwitch}
                  onChange={(e) => setPreferredCodeSwitch(e.target.value)}
                >
                  <option value="hinglish">Hinglish (Hindi + English)</option>
                  <option value="arabic_english">
                    Gulf Arabic + English
                  </option>
                  <option value="manglish">
                    Manglish (Malayalam + English)
                  </option>
                  <option value="english">Indian / GCC English</option>
                </select>
              </div>

              {role === "store_owner" && (
                <>
                  {modalMode === "create" && (
                    <div className="field">
                      <label htmlFor="uExistingStore">
                        Link Existing Store (leave blank to create new store)
                      </label>
                      <select
                        id="uExistingStore"
                        value={storeId}
                        onChange={(e) => setStoreId(e.target.value)}
                      >
                        <option value="">+ Create New Store Below</option>
                        {stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.emirate})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {(!storeId || modalMode !== "create") && (
                    <>
                      <div className="field">
                        <label htmlFor="sName">Baqala Store Name</label>
                        <input
                          id="sName"
                          required={!storeId}
                          value={storeName}
                          onChange={(e) => setStoreName(e.target.value)}
                          placeholder="e.g. Al Barakah Mini Mart"
                        />
                      </div>

                      <div className="form-row-2">
                        <div className="field">
                          <label htmlFor="sEmirate">Emirate</label>
                          <select
                            id="sEmirate"
                            value={emirate}
                            onChange={(e) => setEmirate(e.target.value)}
                          >
                            <option value="Dubai">Dubai</option>
                            <option value="Abu Dhabi">Abu Dhabi</option>
                            <option value="Sharjah">Sharjah</option>
                            <option value="Ajman">Ajman</option>
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor="sArea">Area</label>
                          <input
                            id="sArea"
                            value={area}
                            onChange={(e) => setArea(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="field">
                        <label htmlFor="sOrderSeq">
                          Starting / Next Order Number (1001+)
                        </label>
                        <input
                          id="sOrderSeq"
                          type="number"
                          min={1001}
                          step={1}
                          value={startingOrderNumber}
                          onChange={(e) =>
                            setStartingOrderNumber(e.target.value)
                          }
                        />
                      </div>
                    </>
                  )}
                </>
              )}

              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
