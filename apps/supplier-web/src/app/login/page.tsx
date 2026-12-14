"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function signInWithEmail(targetEmail: string) {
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

      if (payload.user.role === "superadmin") {
        router.push("/superadmin");
      } else if (payload.user.role === "store_owner") {
        router.push("/admin");
      } else {
        router.push("/");
      }
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="portal-shell" style={{ maxWidth: 540, paddingTop: 48 }}>
      <div className="card">
        <span className="brand-eyebrow">Dhatuganga GCC • Role Access</span>
        <h1 style={{ margin: "12px 0 6px", fontSize: 26 }}>
          Sign In to Portal
        </h1>
        <p className="card-subtitle" style={{ marginBottom: 18 }}>
          Sign in with your Superadmin or Store Owner email to access RBAC
          dashboards.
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
              placeholder="e.g. salim@almadinamart.ae"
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
            Quick Demo Account Switcher
          </div>
          <div className="form-stack">
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() => signInWithEmail("admin@dhatuganga.shop")}
              style={{ textAlign: "left", padding: "10px 12px" }}
            >
              <strong>Superadmin</strong> — admin@dhatuganga.shop (/superadmin)
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() => signInWithEmail("salim@almadinamart.ae")}
              style={{ textAlign: "left", padding: "10px 12px" }}
            >
              <strong>Store Owner (Al Madina Mini Mart)</strong> —
              salim@almadinamart.ae (/admin)
            </button>
          </div>
        </div>

        <div style={{ marginTop: 16, fontSize: 13 }}>
          <Link href="/" className="nav-link">
            Back to Supplier Portal
          </Link>{" "}
          <Link href="/store" className="nav-link">
            Baqala Voice Sim
          </Link>
        </div>
      </div>
    </div>
  );
}
