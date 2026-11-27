"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { classifyDomain, DEFAULT_FILTER_OPTIONS, DOMAIN_RULES } from "@/lib/rules";
import type { BucketId } from "@/types/mailfilter";

export default function RulesPage() {
  const [testDomain, setTestDomain] = useState<string>("ucsd.edu");
  const [isolateWebmail, setIsolateWebmail] = useState<boolean>(true);

  const trimmedDomain = testDomain.trim().toLowerCase();

  const classification = useMemo(() => {
    if (!trimmedDomain) return null;
    return classifyDomain(trimmedDomain, {
      ...DEFAULT_FILTER_OPTIONS,
      isolateSecondaryWebmail: isolateWebmail,
    });
  }, [trimmedDomain, isolateWebmail]);

  const matchedRuleDef = useMemo(() => {
    if (!classification) return null;
    return DOMAIN_RULES.find((r) => r.id === classification.bucketId);
  }, [classification]);

  return (
    <div className="mf-rules-container">
      {/* Header */}
      <div className="mf-page-hero">
        <span className="mf-simple-pill">
          📋 Deterministic Routing Hierarchy
        </span>
        <h1 className="mf-rules-heading">P1 &rarr; P8 Provider Cascade Rules</h1>
        <p className="mf-rules-sub">
          MailFilter Studio processes domains through an immutable, deterministic waterfall. Each domain matches the highest-priority rule in the cascade to prevent consumer or institutional addresses from contaminating Corporate B2B buckets.
        </p>
      </div>

      {/* Interactive Domain Tester Widget */}
      <div className="mf-tester-card">
        <div className="mf-tester-header">
          <div className="mf-tester-title-group">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <h2 className="mf-tester-title">Interactive Domain Rule Checker</h2>
          </div>
          <span className="mf-tester-hint">Test any domain to see its exact bucket route</span>
        </div>

        <div className="mf-tester-body">
          <div className="mf-tester-input-row">
            <div className="mf-tester-field">
              <label htmlFor="domain-input" className="mf-tester-label">
                Enter Domain to Test:
              </label>
              <input
                id="domain-input"
                type="text"
                className="mf-tester-input"
                placeholder="e.g., ucsd.edu, proton.me, acme.co, yahoo.co.uk"
                value={testDomain}
                onChange={(e) => setTestDomain(e.target.value)}
              />
            </div>

            <div className="mf-tester-presets">
              <span className="mf-tester-preset-label">Quick samples:</span>
              {["gmail.com", "yahoo.fr", "outlook.de", "mit.edu", "stripe.com", "proton.me"].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="mf-preset-btn"
                  onClick={() => setTestDomain(sample)}
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          <div className="mf-tester-toggle-row">
            <label className="mf-toggle-label">
              <input
                type="checkbox"
                checked={isolateWebmail}
                onChange={(e) => setIsolateWebmail(e.target.checked)}
              />
              <span>Isolate secondary consumer webmail (Proton, Zoho, Fastmail) into P8 Other</span>
            </label>
          </div>

          {/* Test Result Display */}
          {matchedRuleDef && classification && (
            <div
              className="mf-tester-result"
              style={{
                borderLeftColor: matchedRuleDef.accentHex,
                backgroundColor: matchedRuleDef.badgeBgHex,
              }}
            >
              <div className="mf-tester-result-top">
                <span
                  className="mf-tester-badge"
                  style={{ backgroundColor: matchedRuleDef.accentHex }}
                >
                  {matchedRuleDef.priority} &middot; {matchedRuleDef.shortLabel}
                </span>
                <span className="mf-tester-bucket-name">{matchedRuleDef.label}</span>
              </div>
              <div className="mf-tester-result-detail">
                <strong>Matched Rule:</strong> <code>{classification.matchedRule}</code>
              </div>
              <p className="mf-tester-result-desc">{matchedRuleDef.matchDescription}</p>
            </div>
          )}
        </div>
      </div>

      {/* Complete Rules Directory */}
      <div className="mf-rules-grid">
        {DOMAIN_RULES.map((rule) => (
          <div
            key={rule.id}
            className="mf-rule-card"
            style={{ borderTopColor: rule.accentHex }}
          >
            <div className="mf-rule-card-header">
              <span
                className="mf-rule-badge"
                style={{ backgroundColor: rule.accentHex }}
              >
                {rule.priority}
              </span>
              <div className="mf-rule-card-titles">
                <h3 className="mf-rule-card-title">{rule.label}</h3>
                <span className="mf-rule-card-tagline">{rule.tagline}</span>
              </div>
            </div>

            <p className="mf-rule-card-desc">{rule.matchDescription}</p>

            <div className="mf-rule-card-patterns">
              <span className="mf-rule-patterns-label">Matched Patterns &amp; Domains:</span>
              <div className="mf-rule-pills">
                {rule.patternHints.map((hint) => (
                  <span key={hint} className="mf-rule-pill">
                    {hint}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* RFC Syntax Hygiene Section */}
      <div className="mf-rfc-card">
        <h2 className="mf-rfc-title">RFC 5322 Syntax Hygiene Filters</h2>
        <p className="mf-rfc-desc">
          Prior to domain segmentation, every raw token passes through rigorous RFC syntax validation. Tokens failing syntax checks are isolated into the <code>rejected_malformed_audit.csv</code> audit bundle with exact line numbers and rejection reasons.
        </p>

        <div className="mf-rfc-grid">
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">MISSING_AT_SYMBOL</span>
            <p>Line missing the mandatory <code>@</code> delimiter separating local-part and domain.</p>
          </div>
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">MULTIPLE_AT_SYMBOLS</span>
            <p>Malformed entries containing more than one <code>@</code> character.</p>
          </div>
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">INVALID_LOCAL_PART</span>
            <p>Local-part starting/ending with a period, containing spaces, or invalid ASCII characters.</p>
          </div>
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">LOCAL_PART_TOO_LONG</span>
            <p>Local mailbox part exceeding RFC limit of 64 octets.</p>
          </div>
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">EMAIL_TOO_LONG</span>
            <p>Total email address string exceeding RFC limit of 254 octets.</p>
          </div>
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">MISSING_DOMAIN_DOT</span>
            <p>Domain without a top-level delimiter (e.g. <code>user@localhost</code>).</p>
          </div>
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">CONSECUTIVE_DOTS</span>
            <p>Disallowed consecutive dots in either local part or domain (e.g. <code>user..name@domain.com</code>).</p>
          </div>
          <div className="mf-rfc-item">
            <span className="mf-rfc-code">INVALID_TLD</span>
            <p>Top-level domain containing non-alphabetic characters or fewer than 2 characters.</p>
          </div>
        </div>
      </div>

      {/* Navigation Call to Action */}
      <div className="mf-page-footer-nav">
        <Link href="/" className="mf-btn mf-btn-secondary">
          &larr; Back to Quick Clean
        </Link>
        <Link href="/workbench" className="mf-btn mf-btn-primary">
          Open Studio Workbench &rarr;
        </Link>
      </div>
    </div>
  );
}
