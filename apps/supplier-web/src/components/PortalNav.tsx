"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SessionUser } from "@/lib/auth";

interface PortalNavProps {
  activePath: "/" | "/store" | "/admin" | "/superadmin";
  sessionUser: SessionUser | null;
}

export function PortalNav({ activePath, sessionUser }: PortalNavProps) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="compliance-strip">
      <Link
        href="/"
        className={`nav-link ${activePath === "/" ? "nav-link-active" : ""}`}
      >
        Supplier Portal
      </Link>
      <Link
        href="/store"
        className={`nav-link ${
          activePath === "/store" ? "nav-link-active" : ""
        }`}
      >
        Store &amp; Voice Sim
      </Link>
      <Link
        href="/admin"
        className={`nav-link ${
          activePath === "/admin" ? "nav-link-active" : ""
        }`}
      >
        Store Admin
      </Link>
      <Link
        href="/superadmin"
        className={`nav-link ${
          activePath === "/superadmin" ? "nav-link-active" : ""
        }`}
      >
        Superadmin
      </Link>

      {sessionUser ? (
        <>
          <span className="pill pill-green" title={sessionUser.email}>
            Role: {sessionUser.role}
          </span>
          <button
            type="button"
            className="btn-ghost"
            disabled={loggingOut}
            onClick={handleLogout}
          >
            {loggingOut ? "..." : "Logout"}
          </button>
        </>
      ) : (
        <Link href="/login" className="nav-link">
          Sign In
        </Link>
      )}
    </div>
  );
}
