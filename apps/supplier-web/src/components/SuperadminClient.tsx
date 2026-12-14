"use client";

import { useState } from "react";
import type { SessionUser } from "@/lib/auth";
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

export function SuperadminClient({
  sessionUser,
  initialUsers,
  initialStores,
}: {
  sessionUser: SessionUser;
  initialUsers: SuperadminUserRow[];
  initialStores: SuperadminStoreRow[];
}) {
  const [users, setUsers] = useState<SuperadminUserRow[]>(initialUsers);
  const [stores] = useState<SuperadminStoreRow[]>(initialStores);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal state (null = closed, "create" = new user, SuperadminUserRow = edit)
  const [modalMode, setModalMode] = useState<"create" | SuperadminUserRow | null>(
    null
  );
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
            Dhatuganga GCC • Superadmin Console
          </span>
          <h1>Multi-Tenant Users &amp; Baqala Stores</h1>
          <p>
            Create, edit, activate, or remove `app_users` and linked `stores`
            with Emirate, E.164 phone, code-switch language, and starting order
            sequence (1001+).
          </p>
        </div>

        <PortalNav activePath="/superadmin" sessionUser={sessionUser} />
      </header>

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

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Registered Users ({users.length})
            </h2>
            <p className="card-subtitle">
              Role-based access control backed by Supabase `app_users` &amp;
              `stores`.
            </p>
          </div>
          <button
            type="button"
            className="btn-inline"
            onClick={openCreateModal}
          >
            + Create User &amp; Store
          </button>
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
              {users.map((u) => {
                const linkedStore = unwrapStore(u.stores);
                return (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.full_name}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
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
                            style={{ fontSize: 12, color: "var(--text-muted)" }}
                          >
                            {linkedStore.area}, {linkedStore.emirate}
                          </div>
                        </>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>
                          Global Admin
                        </span>
                      )}
                    </td>
                    <td>
                      <div>{u.phone_e164 ?? linkedStore?.phone_e164 ?? "—"}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {u.preferred_code_switch}
                      </div>
                    </td>
                    <td>
                      {linkedStore ? `#${linkedStore.next_order_number}` : "—"}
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
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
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
                    <option value="superadmin">superadmin</option>
                    <option value="supplier">supplier</option>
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
                <label htmlFor="uCodeSwitch">Preferred Code-Switch Language</label>
                <select
                  id="uCodeSwitch"
                  value={preferredCodeSwitch}
                  onChange={(e) => setPreferredCodeSwitch(e.target.value)}
                >
                  <option value="hinglish">Hinglish (Hindi + English)</option>
                  <option value="arabic_english">
                    Gulf Arabic + English
                  </option>
                  <option value="manglish">Manglish (Malayalam + English)</option>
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
