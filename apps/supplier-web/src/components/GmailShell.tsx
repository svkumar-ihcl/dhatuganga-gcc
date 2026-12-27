"use client";

import { useEffect, useState, type ReactNode } from "react";

export interface GmailNavItem {
  id: string;
  label: string;
  badge?: number;
  icon: ReactNode;
}

interface GmailShellProps {
  brandTitle?: string;
  brandSubtitle?: string;
  headerRight?: ReactNode;
  navItems: GmailNavItem[];
  activeView: string;
  onSelectView: (id: string) => void;
  renderBottomNav: (collapsed: boolean, closeMobile: () => void) => ReactNode;
  children: ReactNode;
}

export function GmailShell({
  brandTitle = "Dhatuganga",
  brandSubtitle,
  headerRight,
  navItems,
  activeView,
  onSelectView,
  renderBottomNav,
  children,
}: GmailShellProps) {
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen]);

  function handleHamburgerClick() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileDrawerOpen((prev) => !prev);
    } else {
      setSidebarExpanded((prev) => !prev);
    }
  }

  function handleSelect(id: string) {
    onSelectView(id);
    setMobileDrawerOpen(false);
  }

  const renderSidebarContent = (collapsed: boolean) => (
    <>
      <div className="gmail-nav-group">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`gmail-nav-item ${
                isActive ? "gmail-nav-item-active" : ""
              }`}
              onClick={() => handleSelect(item.id)}
              title={
                item.badge !== undefined
                  ? `${item.label} (${item.badge})`
                  : item.label
              }
            >
              {item.icon}
              {!collapsed && (
                <>
                  <span className="gmail-nav-label">{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="gmail-nav-badge">{item.badge}</span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>

      <div>
        <div className="gmail-nav-divider" />
        <div className="gmail-nav-group">
          {renderBottomNav(collapsed, () => setMobileDrawerOpen(false))}
        </div>
      </div>
    </>
  );

  return (
    <div className="gmail-shell">
      <header className="gmail-appbar">
        <div className="gmail-appbar-left">
          <button
            type="button"
            className="gmail-menu-btn"
            onClick={handleHamburgerClick}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileDrawerOpen || sidebarExpanded}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="4" x2="20" y1="6" y2="6" />
              <line x1="4" x2="20" y1="12" y2="12" />
              <line x1="4" x2="20" y1="18" y2="18" />
            </svg>
          </button>

          <div className="gmail-brand-block">
            <span className="gmail-brand-mark">DG</span>
            <span className="gmail-brand-title">{brandTitle}</span>
            {brandSubtitle && (
              <span className="gmail-store-pill">{brandSubtitle}</span>
            )}
          </div>
        </div>

        {headerRight && (
          <div className="header-actions-wrap">{headerRight}</div>
        )}
      </header>

      {mobileDrawerOpen && (
        <div
          className="gmail-mobile-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation Menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileDrawerOpen(false);
            }
          }}
        >
          <aside className="gmail-mobile-drawer">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      <div className="gmail-body">
        <aside
          className={`gmail-sidebar ${
            sidebarExpanded ? "" : "gmail-sidebar-collapsed"
          }`}
          aria-label="Sidebar Navigation"
        >
          {renderSidebarContent(!sidebarExpanded)}
        </aside>

        <main className="gmail-main">{children}</main>
      </div>
    </div>
  );
}
