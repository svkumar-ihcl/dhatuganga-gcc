"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { SessionUser } from "@/lib/auth";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

function getRoleDefaultRoute(role: string): string {
  if (role === "superadmin") return "/superadmin";
  if (role === "supplier") return "/supplier";
  return "/admin";
}

function formatAuthError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes("email not confirmed")) {
    return "Email not confirmed yet. Please check your inbox and click the verification link before logging in.";
  }
  if (lower.includes("invalid login credentials")) {
    return "Invalid email or password. Please check your credentials and try again.";
  }
  return rawMessage;
}

export function PartnerAuthCard({
  sessionUser,
}: {
  sessionUser: SessionUser | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const authErrorParam = searchParams.get("authError");

  // Login form state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    authErrorParam ? decodeURIComponent(authErrorParam) : null
  );

  // Sign Up Modal state
  const [showSignUpModal, setShowSignUpModal] = useState(false);
  const [signUpName, setSignUpName] = useState("");
  const [signUpEmail, setSignUpEmail] = useState("");
  const [signUpPassword, setSignUpPassword] = useState("");
  const [signUpConfirmPassword, setSignUpConfirmPassword] = useState("");
  const [signUpRole, setSignUpRole] = useState<"store_owner" | "supplier">(
    "store_owner"
  );
  const [signUpLoading, setSignUpLoading] = useState(false);
  const [signUpError, setSignUpError] = useState<string | null>(null);
  const [signUpSuccess, setSignUpSuccess] = useState(false);

  const activePortalHref = sessionUser
    ? getRoleDefaultRoute(sessionUser.role)
    : "/";

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg("Please enter both email and password.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const supabase = getSupabaseBrowserClient();
      let loginBody: Record<string, string> = {
        email: cleanEmail,
        password,
      };

      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error || !data.session?.access_token) {
          throw new Error(
            formatAuthError(error?.message ?? "Invalid login credentials.")
          );
        }

        loginBody = { accessToken: data.session.access_token };
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginBody),
      });

      const payload = (await res.json()) as {
        user?: { role: string };
        error?: string;
      };

      if (!res.ok || !payload.user) {
        throw new Error(
          formatAuthError(payload.error ?? "Sign in failed. Please try again.")
        );
      }

      const roleDefault = getRoleDefaultRoute(payload.user.role);
      const destination =
        nextParam && nextParam.startsWith("/") ? nextParam : roleDefault;

      router.push(destination);
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? formatAuthError(err.message) : "Sign in failed."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSignUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSignUpError(null);

    const fullName = signUpName.trim();
    const cleanEmail = signUpEmail.trim().toLowerCase();

    if (!fullName || !cleanEmail || !signUpPassword) {
      setSignUpError("All fields are required.");
      return;
    }

    if (signUpPassword.length < 6) {
      setSignUpError("Password must be at least 6 characters.");
      return;
    }

    if (signUpPassword !== signUpConfirmPassword) {
      setSignUpError("Passwords do not match.");
      return;
    }

    setSignUpLoading(true);

    try {
      const supabase = getSupabaseBrowserClient();
      const emailRedirectTo = `${window.location.origin}/auth/callback`;

      if (supabase) {
        const { error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: signUpPassword,
          options: {
            emailRedirectTo,
            data: {
              full_name: fullName,
              role: signUpRole,
            },
          },
        });

        if (error) {
          throw new Error(error.message);
        }
      } else {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName,
            email: cleanEmail,
            password: signUpPassword,
            role: signUpRole,
            emailRedirectTo,
          }),
        });

        const payload = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(payload.error ?? "Failed to create account.");
        }
      }

      setSignUpSuccess(true);
    } catch (err) {
      setSignUpError(
        err instanceof Error ? err.message : "Failed to create account."
      );
    } finally {
      setSignUpLoading(false);
    }
  }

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

  function openSignUpModal() {
    setSignUpError(null);
    setSignUpSuccess(false);
    setShowSignUpModal(true);
  }

  function closeSignUpModal() {
    setShowSignUpModal(false);
    setSignUpError(null);
    if (signUpSuccess) {
      setSignUpName("");
      setSignUpEmail("");
      setSignUpPassword("");
      setSignUpConfirmPassword("");
      setSignUpSuccess(false);
    }
  }

  return (
    <>
      <aside id="gateway-login" className="card">
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 className="card-title">Partner Sign In</h2>
            <p className="card-subtitle">
              Sign in with your verified email and password to access your
              role-protected workspace.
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
          <form className="form-stack" onSubmit={handleLoginSubmit}>
            <div className="field">
              <label htmlFor="partnerEmail">Email</label>
              <input
                id="partnerEmail"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.ae"
              />
            </div>

            <div className="field">
              <label htmlFor="partnerPassword">Password</label>
              <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                <input
                  id="partnerPassword"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  style={{ width: "100%", paddingRight: 64 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  style={{
                    position: "absolute",
                    right: 8,
                    background: "transparent",
                    border: "none",
                    color: "var(--text-muted)",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: "4px 6px",
                  }}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {errorMsg && <div className="alert alert-error">{errorMsg}</div>}

            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="submit"
                className="btn-primary"
                disabled={loading}
                style={{ flex: 1 }}
              >
                {loading ? "Logging In..." : "Login"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={loading}
                onClick={openSignUpModal}
                style={{
                  flex: 1,
                  border: "1px solid var(--border)",
                  fontWeight: 600,
                }}
              >
                Sign Up
              </button>
            </div>
          </form>
        )}
      </aside>

      {/* Sign Up Popup Modal */}
      {showSignUpModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="signup-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            backgroundColor: "rgba(15, 23, 42, 0.62)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: 460,
              position: "relative",
              boxShadow: "0 24px 48px rgba(15, 23, 42, 0.28)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <span className="brand-eyebrow">New Partner Registration</span>
                <h2
                  id="signup-modal-title"
                  className="card-title"
                  style={{ marginTop: 6 }}
                >
                  Create Dhatuganga Account
                </h2>
              </div>
              <button
                type="button"
                onClick={closeSignUpModal}
                aria-label="Close Sign Up Modal"
                className="btn-ghost"
                style={{ padding: "4px 10px", fontSize: 16 }}
              >
                ✕
              </button>
            </div>

            {signUpSuccess ? (
              <div className="form-stack">
                <div className="alert alert-success" style={{ lineHeight: 1.5 }}>
                  <strong>Confirmation email sent!</strong> Please check your
                  inbox and click the link to verify your account before logging
                  in.
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={closeSignUpModal}
                >
                  Back to Login
                </button>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handleSignUpSubmit}>
                <div className="field">
                  <label htmlFor="signUpFullName">Full Name</label>
                  <input
                    id="signUpFullName"
                    type="text"
                    required
                    value={signUpName}
                    onChange={(e) => setSignUpName(e.target.value)}
                    placeholder="e.g. Salim Al Mansoori"
                  />
                </div>

                <div className="field">
                  <label htmlFor="signUpEmail">Email</label>
                  <input
                    id="signUpEmail"
                    type="email"
                    required
                    value={signUpEmail}
                    onChange={(e) => setSignUpEmail(e.target.value)}
                    placeholder="owner@baqala.ae"
                  />
                </div>

                <div className="field">
                  <label htmlFor="signUpRole">Account Role</label>
                  <select
                    id="signUpRole"
                    value={signUpRole}
                    onChange={(e) =>
                      setSignUpRole(
                        e.target.value === "supplier"
                          ? "supplier"
                          : "store_owner"
                      )
                    }
                  >
                    <option value="store_owner">Store Owner / Kirana</option>
                    <option value="supplier">Supplier / Wholesaler</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="signUpPassword">
                    Password (min 6 characters)
                  </label>
                  <input
                    id="signUpPassword"
                    type="password"
                    required
                    minLength={6}
                    value={signUpPassword}
                    onChange={(e) => setSignUpPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                  />
                </div>

                <div className="field">
                  <label htmlFor="signUpConfirmPassword">
                    Confirm Password
                  </label>
                  <input
                    id="signUpConfirmPassword"
                    type="password"
                    required
                    minLength={6}
                    value={signUpConfirmPassword}
                    onChange={(e) => setSignUpConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                  />
                </div>

                {signUpError && (
                  <div className="alert alert-error">{signUpError}</div>
                )}

                <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={closeSignUpModal}
                    disabled={signUpLoading}
                    style={{ flex: 1, border: "1px solid var(--border)" }}
                  >
                    Back to Login
                  </button>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={signUpLoading}
                    style={{ flex: 1 }}
                  >
                    {signUpLoading ? "Creating..." : "Create Account"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
