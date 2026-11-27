"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ENGINE_VERSION } from "@/lib/rules";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Quick Clean",
    badge: "Simplest",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
    ),
  },
  {
    href: "/workbench",
    label: "Studio Workbench",
    badge: "P1-P8 Pro",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </svg>
    ),
  },
  {
    href: "/rules",
    label: "Routing Rules",
    badge: "8 Buckets",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </svg>
    ),
  },
  {
    href: "/docs",
    label: "API & Docs",
    badge: "REST",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
      </svg>
    ),
  },
];

export function Header() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="mf-global-header">
      <div className="mf-header-container">
        {/* Logo and Brand */}
        <div className="mf-brand-group">
          <Link href="/" className="mf-brand-link">
            <div className="mf-brand-icon-box">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
            </div>
            <div className="mf-brand-text">
              <span className="mf-brand-name">
                MailFilter<span className="mf-brand-accent">Studio</span>
              </span>
              <span className="mf-brand-tagline">Next.js &middot; v{ENGINE_VERSION}</span>
            </div>
          </Link>
        </div>

        {/* Desktop Navigation Menu */}
        <nav className="mf-nav-desktop" aria-label="Main Navigation">
          <ul className="mf-nav-list">
            {NAV_ITEMS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(item.href);

              return (
                <li key={item.href} className="mf-nav-item">
                  <Link
                    href={item.href}
                    className={`mf-nav-link ${isActive ? "mf-nav-link-active" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <span className="mf-nav-icon">{item.icon}</span>
                    <span className="mf-nav-label">{item.label}</span>
                    {item.badge && (
                      <span className={`mf-nav-badge ${isActive ? "mf-nav-badge-active" : ""}`}>
                        {item.badge}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Status Pill & Mobile Toggle */}
        <div className="mf-header-right">
          <div className="mf-status-pill-header" title="Engine operational in-browser and serverless">
            <span className="mf-status-dot-pulse" aria-hidden="true" />
            <span className="mf-status-text">Engine Ready</span>
          </div>

          <button
            type="button"
            className="mf-mobile-toggle-btn"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="mf-mobile-drawer">
          <ul className="mf-mobile-nav-list">
            {NAV_ITEMS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(item.href);

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`mf-mobile-nav-link ${isActive ? "mf-mobile-nav-link-active" : ""}`}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <span className="mf-nav-icon">{item.icon}</span>
                    <span className="mf-nav-label">{item.label}</span>
                    <span className="mf-mobile-badge">{item.badge}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </header>
  );
}
