"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SessionUser } from "@/lib/auth";

const TRADE_CATEGORIES = [
  {
    tag: "Staples & Oils",
    title: "Daily Staples & Cooking Oils",
    skus: "Fine White Sugar 1kg, Basmati Rice 5kg, Sunflower Oil 1.5L",
    mechanic: "Volume Tier Slab: 80 -> 100 kg Sugar unlocks 8% supplier rebate.",
  },
  {
    tag: "Beverages",
    title: "Tea, Karak & Beverages",
    skus: "Loose Black Tea 400g, Al Ain Water 24x500ml, Zafran Karak Mix",
    mechanic: "Cross-Sell Bonus: 15% launch discount on 10-pack new brands.",
  },
  {
    tag: "Bakery & Snacks",
    title: "Biscuits & Impulse Snacks",
    skus: "Deira Bake Cardamom Tea Biscuits & Butter Coconut Crunch Cartons",
    mechanic: "Carton-level replenishment synced with 1-month warehouse stock.",
  },
  {
    tag: "Spices & HoReCa",
    title: "Heritage Indian Masalas & HoReCa",
    skus: "Sahyadri Heritage Garam Masala, Kashmiri Chilli, Biryani & 1kg Packs",
    mechanic: "B2B box & catering packs with deterministic 5% UAE VAT billing.",
  },
];

export function HomeGatewayClient({
  sessionUser,
}: {
  sessionUser: SessionUser | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSignIn(targetEmail: string, targetRoute?: string) {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });

      const payload = (await res.json()) as {
        user?: { role: string };
        error?: string;
      };

      if (!res.ok || !payload.user) {
        throw new Error(payload.error ?? "Sign in failed.");
      }

      const defaultRoute =
        payload.user.role === "superadmin"
          ? "/superadmin"
          : payload.user.role === "supplier"
          ? "/supplier"
          : "/admin";

      router.push(targetRoute || defaultRoute);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  const activePortalHref =
    sessionUser?.role === "superadmin"
      ? "/superadmin"
      : sessionUser?.role === "supplier"
      ? "/supplier"
      : "/admin";

  return (
    <div className="portal-shell">
      {/* Top Bar */}
      <header className="home-header">
        <Link href="/" className="home-logo">
          <span className="home-logo-mark">DG</span>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>Dhatuganga</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              GCC B2B Trade &amp; AI Replenishment
            </div>
          </div>
        </Link>

        <nav className="home-nav-links" aria-label="Home Navigation">
          <a href="#platform" className="home-anchor">
            Platform
          </a>
          <a href="#categories" className="home-anchor">
            Trade Categories
          </a>
          <a href="#compliance" className="home-anchor">
            UAE Compliance
          </a>

          {sessionUser ? (
            <>
              <span className="pill pill-green">Role: {sessionUser.role}</span>
              <Link href={activePortalHref} className="nav-link nav-link-active">
                Open Portal
              </Link>
              <button
                type="button"
                className="btn-ghost"
                disabled={loading}
                onClick={handleLogout}
              >
                Logout
              </button>
            </>
          ) : (
            <a href="#gateway-login" className="nav-link nav-link-active">
              Partner Sign In
            </a>
          )}
        </nav>
      </header>

      {/* Hero Section (2-column split) */}
      <section id="platform" className="hero-split">
        <div>
          <span className="brand-eyebrow">
            Dubai • Abu Dhabi • GCC Wholesale Network
          </span>
          <h1 className="hero-headline">
            Autonomous Voice &amp; Digital Replenishment for GCC Baqalas &amp;
            Wholesalers
          </h1>
          <p className="hero-subcopy">
            Free B2B inventory tracking and code-switched AI voice ordering in
            Hinglish, Gulf Arabic + English, and Manglish — backed by
            deterministic AED + 5% UAE VAT billing and supplier-funded volume
            rebates.
          </p>

          <div className="trust-row">
            <span className="pill pill-green">
              UAE TDRA Compliant (09:00–18:00 GST)
            </span>
            <span className="pill pill-green">5% FTA VAT Ready</span>
            <span className="pill">Sequential Order Tracking #1001+</span>
          </div>
        </div>

        {/* Embedded Sign-In Card */}
        <aside id="gateway-login" className="card">
          <div className="card-header" style={{ marginBottom: 10 }}>
            <div>
              <h2 className="card-title">Partner Sign In</h2>
              <p className="card-subtitle">
                Authenticate once to access your role-protected workspace.
              </p>
            </div>
          </div>

          {sessionUser ? (
            <div className="form-stack">
              <div className="alert alert-success">
                Signed in as <strong>{sessionUser.fullName}</strong> (
                {sessionUser.role})
              </div>
              <Link
                href={activePortalHref}
                className="btn-primary"
                style={{ textAlign: "center", textDecoration: "none" }}
              >
                Continue to {activePortalHref}
              </Link>
              <button
                type="button"
                className="btn-ghost"
                disabled={loading}
                onClick={handleLogout}
              >
                Switch Account / Logout
              </button>
            </div>
          ) : (
            <>
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (email.trim()) {
                    void handleSignIn(email.trim());
                  }
                }}
              >
                <div className="field">
                  <label htmlFor="homeEmail">Partner Email</label>
                  <input
                    id="homeEmail"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="supplier@dhatuganga.shop"
                  />
                </div>

                {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

                <button type="submit" className="btn-primary" disabled={loading}>
                  {loading ? "Signing In..." : "Sign In"}
                </button>
              </form>

              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: "1px solid var(--border)",
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "var(--text-muted)",
                    marginBottom: 8,
                  }}
                >
                  Instant Partner Access
                </div>
                <div className="form-stack" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={loading}
                    onClick={() =>
                      handleSignIn("supplier@dhatuganga.shop", "/supplier")
                    }
                    style={{ textAlign: "left" }}
                  >
                    <strong>Wholesaler Portal</strong> → /supplier
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={loading}
                    onClick={() =>
                      handleSignIn("salim@almadinamart.ae", "/admin")
                    }
                    style={{ textAlign: "left" }}
                  >
                    <strong>Store Owner Admin</strong> → /admin
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={loading}
                    onClick={() =>
                      handleSignIn("salim@almadinamart.ae", "/store")
                    }
                    style={{ textAlign: "left" }}
                  >
                    <strong>Store Replenishment &amp; Voice AI</strong> → /store
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={loading}
                    onClick={() =>
                      handleSignIn("admin@dhatuganga.shop", "/superadmin")
                    }
                    style={{ textAlign: "left" }}
                  >
                    <strong>Superadmin Console</strong> → /superadmin
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>
      </section>

      {/* Trade & Catalog Showcase Grid */}
      <section id="categories" style={{ marginBottom: 14 }}>
        <div style={{ marginBottom: 14 }}>
          <h2 className="card-title" style={{ fontSize: 22 }}>
            GCC Wholesale Trade Categories
          </h2>
          <p className="card-subtitle">
            Live supplier-funded volume slabs and new-brand cross-sells across
            high-velocity baqala essentials.
          </p>
        </div>

        <div className="category-grid">
          {TRADE_CATEGORIES.map((cat) => (
            <article key={cat.title} className="category-card">
              <span className="badge-ok" style={{ alignSelf: "flex-start" }}>
                {cat.tag}
              </span>
              <h3 style={{ margin: "4px 0 0", fontSize: 16 }}>{cat.title}</h3>
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  color: "var(--text-muted)",
                  lineHeight: 1.45,
                }}
              >
                {cat.skus}
              </p>
              <div
                style={{
                  marginTop: "auto",
                  paddingTop: 8,
                  borderTop: "1px dashed var(--border)",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--primary)",
                }}
              >
                {cat.mechanic}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Two-Sided Role Entry Cards */}
      <section id="compliance" className="role-entry-grid">
        <div className="card">
          <span className="brand-eyebrow">Baqala &amp; Mini Marts</span>
          <h2 className="card-title" style={{ marginTop: 10 }}>
            For Baqala &amp; Supermarket Owners
          </h2>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>
            Track &lt; 4-day low-stock items, place hands-free voice orders in
            Hinglish, Arabic, or Manglish, and manage sequential #1001+
            deliveries with deterministic AED + 5% UAE VAT receipts.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link href="/store" className="nav-link nav-link-active">
              Open Store &amp; Voice AI (/store)
            </Link>
            <Link href="/admin" className="nav-link">
              Open Store Admin (/admin)
            </Link>
          </div>
        </div>

        <div className="card">
          <span className="brand-eyebrow">FMCG Wholesalers</span>
          <h2 className="card-title" style={{ marginTop: 10 }}>
            For FMCG Distributors &amp; Brands
          </h2>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>
            Publish volume-tier step-up promotions (e.g., 80 → 100 kg Sugar),
            bulk-upload SKU catalogs &amp; 1-month warehouse stock via CSV, and
            reach opted-in UAE baqalas within TDRA hours.
          </p>
          <Link href="/supplier" className="nav-link nav-link-active">
            Open Supplier Portal (/supplier)
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="home-footer">
        <div>
          <strong>dhatuganga.shop</strong> — GCC B2B Grocery Inventory &amp;
          Voice Ordering Platform
        </div>
        <div>
          AED Currency • 5% UAE FTA VAT • Zero LLM Math • TDRA 09:00–18:00 GST
        </div>
      </footer>
    </div>
  );
}
