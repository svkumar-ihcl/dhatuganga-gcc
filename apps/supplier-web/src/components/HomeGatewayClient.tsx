"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { PartnerAuthCard } from "@/components/PartnerAuthCard";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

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
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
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

        {/* Embedded Email + Password Sign-In & Sign-Up Card */}
        <Suspense
          fallback={
            <aside className="card">
              <div className="card-subtitle">Loading sign-in...</div>
            </aside>
          }
        >
          <PartnerAuthCard sessionUser={sessionUser} />
        </Suspense>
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

      {/* Two-Sided Role Overview Cards (no unauthenticated bypass links) */}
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
          {sessionUser &&
          (sessionUser.role === "store_owner" ||
            sessionUser.role === "superadmin") ? (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Link href="/store" className="nav-link nav-link-active">
                Open Store &amp; Voice AI
              </Link>
              <Link href="/admin" className="nav-link">
                Open Store Admin
              </Link>
            </div>
          ) : (
            <a href="#gateway-login" className="nav-link nav-link-active">
              Sign In as Store Owner
            </a>
          )}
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
          {sessionUser &&
          (sessionUser.role === "supplier" ||
            sessionUser.role === "superadmin") ? (
            <Link href="/supplier" className="nav-link nav-link-active">
              Open Supplier Portal
            </Link>
          ) : (
            <a href="#gateway-login" className="nav-link nav-link-active">
              Sign In as Supplier
            </a>
          )}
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
