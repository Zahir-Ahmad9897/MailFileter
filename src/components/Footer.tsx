import React from "react";
import Link from "next/link";
import { ENGINE_VERSION } from "@/lib/rules";

export function Footer() {
  return (
    <footer className="mf-global-footer">
      <div className="mf-footer-inner">
        <div className="mf-footer-top-grid">
          {/* Column 1: Brand & Privacy Guarantee */}
          <div className="mf-footer-col mf-footer-col-brand">
            <div className="mf-footer-logo-row">
              <span className="mf-footer-brand-name">MailFilter Studio Next</span>
              <span className="mf-footer-version-tag">v{ENGINE_VERSION}</span>
            </div>
            <p className="mf-footer-desc">
              Deterministic email domain segmentation, syntax hygiene, and high-throughput lead telemetry workbench.
            </p>
            <div className="mf-footer-privacy-box">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>
                <strong>100% In-Memory / Ephemeral</strong> — No leads or contact lists are ever saved to a database or sent to third-party servers.
              </span>
            </div>
          </div>

          {/* Column 2: Navigation Pages */}
          <div className="mf-footer-col">
            <h4 className="mf-footer-col-title">Navigation</h4>
            <ul className="mf-footer-links">
              <li>
                <Link href="/" className="mf-footer-link">⚡ Quick Clean (Simplest Mode)</Link>
              </li>
              <li>
                <Link href="/workbench" className="mf-footer-link">🎛️ Studio Workbench (Pro Mode)</Link>
              </li>
              <li>
                <Link href="/rules" className="mf-footer-link">📋 Routing Rules & Providers</Link>
              </li>
              <li>
                <Link href="/docs" className="mf-footer-link">📖 API & Architecture Docs</Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Priority Routing Levels */}
          <div className="mf-footer-col">
            <h4 className="mf-footer-col-title">Routing Cascades</h4>
            <ul className="mf-footer-links mf-footer-links-compact">
              <li><span className="mf-footer-code">P1</span> Gmail & Googlemail</li>
              <li><span className="mf-footer-code">P2</span> Yahoo Mail Network</li>
              <li><span className="mf-footer-code">P3</span> Microsoft Consumer</li>
              <li><span className="mf-footer-code">P4</span> Apple Ecosystem</li>
              <li><span className="mf-footer-code">P5</span> AOL & Verizon</li>
              <li><span className="mf-footer-code">P6</span> Corporate B2B</li>
              <li><span className="mf-footer-code">P7</span> Institutional (.edu/.gov/.org)</li>
              <li><span className="mf-footer-code">P8</span> Secondary Webmail (Proton, Zoho)</li>
            </ul>
          </div>

          {/* Column 4: Endpoints & Health */}
          <div className="mf-footer-col">
            <h4 className="mf-footer-col-title">Endpoints & Health</h4>
            <ul className="mf-footer-links">
              <li>
                <a href="/api/health" target="_blank" rel="noreferrer" className="mf-footer-link">
                  <span className="mf-footer-dot-green" /> /api/health (JSON)
                </a>
              </li>
              <li>
                <a href="/api/rules" target="_blank" rel="noreferrer" className="mf-footer-link">
                  /api/rules (Domain Schema)
                </a>
              </li>
              <li>
                <span className="mf-footer-text-muted">Built with Next.js 16 &middot; React 19 &middot; Turbopack</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mf-footer-bottom-bar">
          <p className="mf-footer-copy">
            &copy; {new Date().getFullYear()} MailFilter Studio. Deterministic email sanitation & priority segmentation engine.
          </p>
          <div className="mf-footer-badges">
            <span className="mf-footer-tech-badge">Next.js App Router</span>
            <span className="mf-footer-tech-badge">Strict TypeScript</span>
            <span className="mf-footer-tech-badge">Pure PKZIP</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
