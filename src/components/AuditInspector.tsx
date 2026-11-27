"use client";

import React, { useMemo, useRef, useState } from "react";
import type { BucketId, SegmentationResult } from "@/types/mailfilter";

interface AuditInspectorProps {
  result: SegmentationResult;
  selectedBucket: BucketId | "all";
  onSelectBucket: (bucketId: BucketId | "all") => void;
}

const ROW_HEIGHT = 40;
const OVERSCAN = 15;

export function AuditInspector({
  result,
  selectedBucket,
  onSelectBucket,
}: AuditInspectorProps) {
  const [activeTab, setActiveTab] = useState<"valid" | "rejected" | "domains">("valid");
  const [searchQuery, setSearchQuery] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  /**
   * Advanced query parsing supporting:
   * - -domain:example.com (negative exclusion)
   * - rule:P7 or rule:corporate
   * - role:true or role:false
   * - mx:verified or mx:failed or mx:unverified
   * - Plain text matching across email, domain, local-part
   */
  const filteredValidRecords = useMemo(() => {
    const rawTokens = searchQuery.trim().split(/\s+/).filter(Boolean);

    let negativeDomains: string[] = [];
    let requiredRule: string | null = null;
    let requiredRole: boolean | null = null;
    let requiredMx: string | null = null;
    let textKeywords: string[] = [];

    for (const token of rawTokens) {
      if (token.startsWith("-domain:")) {
        negativeDomains.push(token.slice(8).toLowerCase());
      } else if (token.startsWith("rule:")) {
        requiredRule = token.slice(5).toLowerCase();
      } else if (token.startsWith("role:")) {
        const val = token.slice(5).toLowerCase();
        requiredRole = val === "true" || val === "1" || val === "yes";
      } else if (token.startsWith("mx:")) {
        requiredMx = token.slice(3).toLowerCase();
      } else {
        textKeywords.push(token.toLowerCase());
      }
    }

    return result.records.filter((rec) => {
      if (selectedBucket !== "all" && rec.bucketId !== selectedBucket) {
        return false;
      }

      const domainLower = rec.domain.toLowerCase();

      // Negative domain exclusion
      for (const neg of negativeDomains) {
        if (domainLower === neg || domainLower.endsWith(`.${neg}`)) {
          return false;
        }
      }

      // Rule filter
      if (requiredRule) {
        const matchStr = `${rec.priority} ${rec.matchedRule} ${rec.bucketId}`.toLowerCase();
        if (!matchStr.includes(requiredRule)) {
          return false;
        }
      }

      // Role account filter
      if (requiredRole !== null && rec.isRoleAccount !== requiredRole) {
        return false;
      }

      // MX status filter
      if (requiredMx !== null) {
        const status = rec.mxStatus ?? "unverified";
        if (status !== requiredMx) {
          return false;
        }
      }

      // Text keywords
      if (textKeywords.length > 0) {
        const fullString = `${rec.email} ${rec.localPart} ${rec.domain} ${rec.matchedRule}`.toLowerCase();
        for (const kw of textKeywords) {
          if (!fullString.includes(kw)) {
            return false;
          }
        }
      }

      return true;
    });
  }, [result.records, selectedBucket, searchQuery]);

  const filteredRejected = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return result.rejected;
    return result.rejected.filter(
      (r) =>
        r.rawToken.toLowerCase().includes(q) ||
        r.reasonCode.toLowerCase().includes(q) ||
        r.reasonDetail.toLowerCase().includes(q)
    );
  }, [result.rejected, searchQuery]);

  const handleCopyEmail = async (email: string) => {
    await navigator.clipboard.writeText(email);
    setCopiedEmail(email);
    setTimeout(() => setCopiedEmail(null), 1500);
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  // Windowed Virtualization Math for 250,000+ rows at 60 FPS
  const containerHeight = 440;
  const totalRows = filteredValidRecords.length;
  const totalHeight = totalRows * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIndex = Math.min(
    totalRows,
    Math.ceil((scrollTop + containerHeight) / ROW_HEIGHT) + OVERSCAN
  );
  const visibleRows = filteredValidRecords.slice(startIndex, endIndex);

  return (
    <section className="mf-card mf-inspector-section" aria-label="Record Audit Inspector">
      <div className="mf-inspector-header">
        <div className="mf-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "valid"}
            className={`mf-tab ${activeTab === "valid" ? "is-active" : ""}`}
            onClick={() => setActiveTab("valid")}
          >
            Segmented Records ({filteredValidRecords.length.toLocaleString()})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "rejected"}
            className={`mf-tab ${activeTab === "rejected" ? "is-active" : ""}`}
            onClick={() => setActiveTab("rejected")}
          >
            Rejected &amp; Malformed ({result.rejected.length.toLocaleString()})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "domains"}
            className={`mf-tab ${activeTab === "domains" ? "is-active" : ""}`}
            onClick={() => setActiveTab("domains")}
          >
            Domain Frequencies ({result.topDomains.length.toLocaleString()})
          </button>
        </div>

        <div className="mf-inspector-search-group">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search queries: -domain:gmail.com, rule:P7, role:true, stripe..."
            className="mf-search-input"
            aria-label="Filter audit records"
          />
          {selectedBucket !== "all" && (
            <button
              type="button"
              className="mf-filter-reset"
              onClick={() => onSelectBucket("all")}
            >
              Clear Bucket Filter ({selectedBucket}) &times;
            </button>
          )}
        </div>
      </div>

      {activeTab === "valid" && (
        <div className="mf-virtual-table-container">
          <div className="mf-virtual-header-row">
            <div className="mf-col-line">#</div>
            <div className="mf-col-email">Clean Email Address</div>
            <div className="mf-col-domain">Domain</div>
            <div className="mf-col-bucket">Bucket</div>
            <div className="mf-col-tags">Hygiene &amp; MX Flags</div>
            <div className="mf-col-action">Action</div>
          </div>

          {filteredValidRecords.length === 0 ? (
            <div className="mf-empty-row">No valid records matched the query.</div>
          ) : (
            <div
              ref={scrollContainerRef}
              className="mf-virtual-scroll-body"
              style={{ height: containerHeight, overflowY: "auto", position: "relative" }}
              onScroll={handleScroll}
            >
              <div style={{ height: totalHeight, width: "100%", position: "relative" }}>
                <div
                  style={{
                    position: "absolute",
                    top: startIndex * ROW_HEIGHT,
                    left: 0,
                    right: 0,
                  }}
                >
                  {visibleRows.map((rec, i) => {
                    const absIndex = startIndex + i;
                    const isCopied = copiedEmail === rec.email;

                    return (
                      <div
                        key={`${rec.email}-${absIndex}`}
                        className="mf-virtual-row"
                        style={{ height: ROW_HEIGHT }}
                      >
                        <div className="mf-col-line mf-font-mono">{rec.sourceLine}</div>
                        <div className="mf-col-email mf-font-mono" title={rec.email}>
                          {rec.email}
                        </div>
                        <div className="mf-col-domain mf-font-mono">{rec.domain}</div>
                        <div className="mf-col-bucket">
                          <span className="mf-bucket-tag">{rec.bucketId.toUpperCase()}</span>
                        </div>
                        <div className="mf-col-tags">
                          {rec.isRoleAccount && (
                            <span className="mf-tag-role" title="Role-based inbox (admin, sales, etc.)">
                              ROLE
                            </span>
                          )}
                          {rec.mxStatus === "verified" && (
                            <span className="mf-tag-mx-ok" title="Verified MX records found">
                              MX:VALID
                            </span>
                          )}
                          {rec.mxStatus === "failed" && (
                            <span className="mf-tag-mx-fail" title="No MX records found">
                              MX:FAIL
                            </span>
                          )}
                        </div>
                        <div className="mf-col-action">
                          <button
                            type="button"
                            className="mf-btn-mini"
                            onClick={() => handleCopyEmail(rec.email)}
                            title="Copy email to clipboard"
                          >
                            {isCopied ? "Copied! ✓" : "Copy"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          <div className="mf-load-more-bar">
            <span>
              Showing {filteredValidRecords.length.toLocaleString()} records &middot; Fixed 40px Virtualized Window (60 FPS)
            </span>
          </div>
        </div>
      )}

      {activeTab === "rejected" && (
        <div className="mf-table-scroll-wrap">
          <table className="mf-audit-table">
            <thead>
              <tr>
                <th className="mf-th-sm">Line</th>
                <th>Raw Token</th>
                <th>Cleaned Candidate</th>
                <th>Rejection Reason</th>
                <th>Diagnostic Detail</th>
              </tr>
            </thead>
            <tbody>
              {filteredRejected.length === 0 ? (
                <tr>
                  <td colSpan={5} className="mf-empty-row">
                    0 rejected records in current query.
                  </td>
                </tr>
              ) : (
                filteredRejected.slice(0, 150).map((rej, idx) => (
                  <tr key={`${rej.rawToken}-${idx}`}>
                    <td className="mf-font-mono">{rej.lineNumber}</td>
                    <td className="mf-font-mono mf-token-cell">{rej.rawToken || "(empty)"}</td>
                    <td className="mf-font-mono">{rej.normalizedCandidate || "(none)"}</td>
                    <td>
                      <span className="mf-reject-badge">{rej.reasonCode}</span>
                    </td>
                    <td className="mf-detail-cell">{rej.reasonDetail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {filteredRejected.length > 150 && (
            <div className="mf-load-more-bar">
              <span>Showing preview of 150 of {filteredRejected.length.toLocaleString()} rejected entries. Download `rejected_malformed_audit.csv` for full list.</span>
            </div>
          )}
        </div>
      )}

      {activeTab === "domains" && (
        <div className="mf-table-scroll-wrap">
          <table className="mf-audit-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Domain</th>
                <th>Priority</th>
                <th>Assigned Bucket</th>
                <th>Address Count</th>
                <th>Share of Valid</th>
              </tr>
            </thead>
            <tbody>
              {result.topDomains.map((dom, idx) => (
                <tr key={dom.domain}>
                  <td className="mf-font-mono">#{idx + 1}</td>
                  <td className="mf-font-mono font-bold">{dom.domain}</td>
                  <td>
                    <span className="mf-priority-pill">{dom.priority}</span>
                  </td>
                  <td>{dom.bucketId.toUpperCase()}</td>
                  <td className="mf-font-mono">{dom.count.toLocaleString()}</td>
                  <td className="mf-font-mono">{dom.shareOfValidPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
