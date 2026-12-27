"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { GmailShell, type GmailNavItem } from "@/components/GmailShell";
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

const COMPLIANCE_CARDS = [
  {
    tag: "UAE TDRA",
    title: "TDRA Outbound Calling Window",
    summary:
      "All automated AI replenishment calls enforce store-level TDRA opt-in and restrict outbound calls to 09:00–18:00 GST (Asia/Dubai).",
  },
  {
    tag: "5% FTA VAT",
    title: "Deterministic AED + 5% UAE VAT",
    summary:
      "Zero LLM math. Every volume-tier discount, cross-sell rebate, and 5% UAE VAT calculation runs in integer fils on the server.",
  },
  {
    tag: "Order #1001+",
    title: "Sequential Per-Store Order Numbers",
    summary:
      "Each baqala receives sequential order IDs (#1001, #1002...) via atomic PostgreSQL RPC allocation for clean spoken and printed receipts.",
  },
  {
    tag: "RBAC & Auth",
    title: "Role-Protected Multi-Tenant Portals",
    summary:
      "Verified email/password login scopes store owners to /store and /admin, suppliers to /supplier, and network admins to /superadmin.",
  },
];

export function HomeGatewayClient({
  sessionUser,
}: {
  sessionUser: SessionUser | null;
}) {
  const router = useRouter();
  const [activeView, setActiveView] = useState<
    "overview" | "categories" | "compliance"
  >("overview");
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
      : "/store";

  const navItems: GmailNavItem[] = [
    {
      id: "overview",
      label: "Overview",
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
          <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      ),
    },
    {
      id: "categories",
      label: "Trade Categories",
      badge: TRADE_CATEGORIES.length,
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
          <rect width="7" height="7" x="3" y="3" rx="1" />
          <rect width="7" height="7" x="14" y="3" rx="1" />
          <rect width="7" height="7" x="14" y="14" rx="1" />
          <rect width="7" height="7" x="3" y="14" rx="1" />
        </svg>
      ),
    },
    {
      id: "compliance",
      label: "UAE Compliance",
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
          <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      ),
    },
  ];

  function focusSignInCard() {
    setActiveView("overview");
    if (typeof document !== "undefined") {
      setTimeout(() => {
        document
          .getElementById("gateway-login")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    }
  }

  return (
    <GmailShell
      brandTitle="Dhatuganga"
      navItems={navItems}
      activeView={activeView}
      onSelectView={(id) =>
        setActiveView(id as "overview" | "categories" | "compliance")
      }
      headerRight={
        sessionUser ? (
          <>
            <span className="pill" style={{ fontSize: 12 }}>
              {sessionUser.fullName} ({sessionUser.role})
            </span>
            <Link
              href={activePortalHref}
              className="btn-primary"
              style={{
                textDecoration: "none",
                padding: "8px 14px",
                fontSize: 13,
              }}
            >
              Open Portal
            </Link>
          </>
        ) : (
          <button
            type="button"
            className="btn-primary"
            style={{ padding: "8px 14px", fontSize: 13 }}
            onClick={focusSignInCard}
          >
            Partner Sign In
          </button>
        )
      }
      renderBottomNav={(collapsed, closeMobile) =>
        sessionUser ? (
          <>
            {(sessionUser.role === "store_owner" ||
              sessionUser.role === "superadmin") && (
              <>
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
                    <span className="gmail-nav-label">
                      Store &amp; Voice AI
                    </span>
                  )}
                </Link>
                <Link
                  href="/admin"
                  className="gmail-nav-item"
                  title="Store Admin"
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
                    <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
                    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                  </svg>
                  {!collapsed && (
                    <span className="gmail-nav-label">Store Admin</span>
                  )}
                </Link>
              </>
            )}

            {(sessionUser.role === "supplier" ||
              sessionUser.role === "superadmin") && (
              <Link
                href="/supplier"
                className="gmail-nav-item"
                title="Supplier Portal"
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
                  <path d="M16.5 9.4 7.55 4.24" />
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                </svg>
                {!collapsed && (
                  <span className="gmail-nav-label">Supplier Portal</span>
                )}
              </Link>
            )}

            {sessionUser.role === "superadmin" && (
              <Link
                href="/superadmin"
                className="gmail-nav-item"
                title="Superadmin"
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
                  <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                </svg>
                {!collapsed && (
                  <span className="gmail-nav-label">Superadmin</span>
                )}
              </Link>
            )}

            {!collapsed && (
              <div className="gmail-role-box">
                ROLE: {sessionUser.role.toUpperCase()}
              </div>
            )}

            <button
              type="button"
              className="gmail-nav-item"
              disabled={loading}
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
                  {loading ? "Logging out..." : "Logout"}
                </span>
              )}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="gmail-nav-item"
            title="Partner Sign In"
            onClick={() => {
              closeMobile();
              focusSignInCard();
            }}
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
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" x2="3" y1="12" y2="12" />
            </svg>
            {!collapsed && (
              <span className="gmail-nav-label">Partner Sign In</span>
            )}
          </button>
        )
      }
    >
      {/* View 1 (Default): Overview + Partner Sign In / Quick Launch */}
      {activeView === "overview" && (
        <section className="hero-split" style={{ marginBottom: 0 }}>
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

            <div className="trust-row" style={{ marginBottom: 18 }}>
              <span className="pill pill-green">
                UAE TDRA Compliant (09:00–18:00 GST)
              </span>
              <span className="pill pill-green">5% FTA VAT Ready</span>
              <span className="pill">Sequential Order Tracking #1001+</span>
            </div>

            {sessionUser && (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {(sessionUser.role === "store_owner" ||
                  sessionUser.role === "superadmin") && (
                  <>
                    <Link
                      href="/store"
                      className="btn-primary"
                      style={{ textDecoration: "none" }}
                    >
                      Go to Store &amp; Voice AI (/store)
                    </Link>
                    <Link href="/admin" className="nav-link">
                      Go to Store Admin (/admin)
                    </Link>
                  </>
                )}
                {(sessionUser.role === "supplier" ||
                  sessionUser.role === "superadmin") && (
                  <Link
                    href="/supplier"
                    className="btn-primary"
                    style={{ textDecoration: "none" }}
                  >
                    Go to Supplier Portal (/supplier)
                  </Link>
                )}
                {sessionUser.role === "superadmin" && (
                  <Link href="/superadmin" className="nav-link">
                    Superadmin (/superadmin)
                  </Link>
                )}
              </div>
            )}
          </div>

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
      )}

      {/* View 2: Trade Categories */}
      {activeView === "categories" && (
        <section>
          <div style={{ marginBottom: 16 }}>
            <h1 className="card-title" style={{ fontSize: 22 }}>
              GCC Wholesale Trade Categories
            </h1>
            <p className="card-subtitle">
              Live supplier-funded volume slabs and new-brand cross-sells across
              high-velocity baqala essentials.
            </p>
          </div>

          <div className="role-entry-grid">
            {TRADE_CATEGORIES.map((cat) => (
              <article key={cat.title} className="category-card">
                <span className="badge-ok" style={{ alignSelf: "flex-start" }}>
                  {cat.tag}
                </span>
                <h2 style={{ margin: "4px 0 0", fontSize: 16 }}>{cat.title}</h2>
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
      )}

      {/* View 3: UAE Compliance */}
      {activeView === "compliance" && (
        <section>
          <div style={{ marginBottom: 16 }}>
            <h1 className="card-title" style={{ fontSize: 22 }}>
              UAE TDRA &amp; FTA VAT Compliance
            </h1>
            <p className="card-subtitle">
              Production-grade safeguards enforced across every voice call,
              promotion slab, and invoice.
            </p>
          </div>

          <div className="role-entry-grid">
            {COMPLIANCE_CARDS.map((item) => (
              <article key={item.title} className="category-card">
                <span className="badge-ok" style={{ alignSelf: "flex-start" }}>
                  {item.tag}
                </span>
                <h2 style={{ margin: "4px 0 0", fontSize: 16 }}>
                  {item.title}
                </h2>
                <p
                  style={{
                    margin: 0,
                    fontSize: 13,
                    color: "var(--text-muted)",
                    lineHeight: 1.5,
                  }}
                >
                  {item.summary}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}
    </GmailShell>
  );
}
