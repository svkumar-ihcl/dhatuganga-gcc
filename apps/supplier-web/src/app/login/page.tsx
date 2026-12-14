"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function signInWithEmail(
    targetEmail: string,
    preferredDestination?: string
  ) {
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
        throw new Error(payload.error ?? "Login failed.");
      }

      const roleDefault =
        payload.user.role === "superadmin"
          ? "/superadmin"
          : payload.user.role === "supplier"
          ? "/supplier"
          : "/admin";

      const destination =
        preferredDestination ||
        (nextParam && nextParam.startsWith("/") ? nextParam : roleDefault);

      router.push(destination);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="portal-shell" style={{ maxWidth: 560, paddingTop: 48 }}>
      <div className="card">
        <span className="brand-eyebrow">Dhatuganga GCC • Partner Sign In</span>
        <h1 style={{ margin: "12px 0 6px", fontSize: 26 }}>
          Sign In to Portal
        </h1>
        <p className="card-subtitle" style={{ marginBottom: 18 }}>
          Sign in with your Wholesaler, Store Owner, or Superadmin email to
          access your role-protected workspace.
        </p>

        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (email.trim()) {
              void signInWithEmail(email.trim());
            }
          }}
        >
          <div className="field">
            <label htmlFor="loginEmail">Account Email</label>
            <input
              id="loginEmail"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. supplier@dhatuganga.shop or salim@almadinamart.ae"
            />
          </div>

          {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? "Signing In..." : "Sign In"}
          </button>
        </form>

        <div
          style={{
            marginTop: 20,
            paddingTop: 16,
            borderTop: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: "var(--text-muted)",
              marginBottom: 10,
            }}
          >
            Instant Partner Access
          </div>
          <div className="form-stack">
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() =>
                signInWithEmail("supplier@dhatuganga.shop", "/supplier")
              }
              style={{ textAlign: "left", padding: "10px 12px" }}
            >
              <strong>Wholesaler / Distributor</strong> —
              supplier@dhatuganga.shop (/supplier)
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() =>
                signInWithEmail("salim@almadinamart.ae", "/admin")
              }
              style={{ textAlign: "left", padding: "10px 12px" }}
            >
              <strong>Store Owner Admin (Al Madina Mini Mart)</strong> —
              salim@almadinamart.ae (/admin)
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() =>
                signInWithEmail("salim@almadinamart.ae", "/store")
              }
              style={{ textAlign: "left", padding: "10px 12px" }}
            >
              <strong>Store Replenishment &amp; Voice AI</strong> —
              salim@almadinamart.ae (/store)
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() =>
                signInWithEmail("admin@dhatuganga.shop", "/superadmin")
              }
              style={{ textAlign: "left", padding: "10px 12px" }}
            >
              <strong>Superadmin</strong> — admin@dhatuganga.shop (/superadmin)
            </button>
          </div>
        </div>

        <div style={{ marginTop: 16, fontSize: 13 }}>
          <Link href="/" className="nav-link">
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="portal-shell" style={{ maxWidth: 560, paddingTop: 48 }}>
          <div className="card">Loading sign-in...</div>
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
