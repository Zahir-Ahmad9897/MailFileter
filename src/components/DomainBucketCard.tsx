"use client";

import React, { useState } from "react";
import type { BucketId, BucketSummary } from "@/types/mailfilter";

interface DomainBucketCardProps {
  bucket: BucketSummary;
  isSelected: boolean;
  onInspect: (bucketId: BucketId) => void;
  onExportTxt: (bucketId: BucketId) => void;
  onExportCsv: (bucketId: BucketId) => void;
  onExportTsv?: (bucketId: BucketId) => void;
  onVerifyCorporateMx?: () => void;
  isVerifyingMx?: boolean;
}

export function DomainBucketCard({
  bucket,
  isSelected,
  onInspect,
  onExportTxt,
  onExportCsv,
  onExportTsv,
  onVerifyCorporateMx,
  isVerifyingMx = false,
}: DomainBucketCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (bucket.count === 0) return;
    await navigator.clipboard.writeText(bucket.emails.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isCorporate = bucket.id === "corporate";

  return (
    <article
      className={`mf-bucket-card ${isSelected ? "is-selected" : ""} ${
        bucket.count === 0 ? "is-empty" : ""
      }`}
    >
      <div className="mf-bucket-top">
        <span
          className="mf-priority-tag"
          style={{
            backgroundColor: bucket.badgeBgHex,
            color: bucket.accentHex,
          }}
        >
          {bucket.priority}
        </span>
        <span className="mf-bucket-share">{bucket.shareOfValidPct.toFixed(1)}%</span>
      </div>

      <h3 className="mf-bucket-title">{bucket.label}</h3>

      <div className="mf-bucket-metric-row">
        <strong className="mf-bucket-count">{bucket.count.toLocaleString()}</strong>
        <span className="mf-bucket-unit">addresses</span>
      </div>

      <div className="mf-meter-track" aria-hidden="true">
        <div
          className="mf-meter-fill"
          style={{
            width: `${Math.min(100, bucket.shareOfValidPct)}%`,
            backgroundColor: bucket.accentHex,
          }}
        />
      </div>

      {bucket.topDomains.length > 0 ? (
        <div className="mf-bucket-domains">
          {bucket.topDomains.slice(0, 3).map((d) => (
            <span key={d.domain} className="mf-domain-chip">
              {d.domain} ({d.count})
            </span>
          ))}
        </div>
      ) : (
        <div className="mf-bucket-empty-note">0 matching leads in current run</div>
      )}

      {isCorporate && onVerifyCorporateMx && (
        <div className="mf-bucket-mx-cta">
          <button
            type="button"
            className="mf-btn mf-btn-sm mf-btn-secondary mf-btn-verify-mx"
            onClick={onVerifyCorporateMx}
            disabled={bucket.count === 0 || isVerifyingMx}
          >
            {isVerifyingMx ? (
              <>
                <span className="mf-spinner" aria-hidden="true" />
                Verifying MX Records...
              </>
            ) : (
              <>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                  <polyline points="22 4 12 14.01 9 11.01" />
                </svg>
                Verify Corporate MX Records
              </>
            )}
          </button>
        </div>
      )}

      <div className="mf-bucket-actions">
        <button
          type="button"
          className="mf-btn-mini"
          disabled={bucket.count === 0}
          onClick={() => onInspect(bucket.id)}
        >
          {isSelected ? "Inspecting" : "Inspect"}
        </button>
        <button
          type="button"
          className="mf-btn-mini"
          disabled={bucket.count === 0}
          onClick={handleCopy}
        >
          {copied ? "Copied!" : "Copy"}
        </button>
        <button
          type="button"
          className="mf-btn-mini"
          disabled={bucket.count === 0}
          onClick={() => onExportTxt(bucket.id)}
        >
          .TXT
        </button>
        <button
          type="button"
          className="mf-btn-mini"
          disabled={bucket.count === 0}
          onClick={() => onExportCsv(bucket.id)}
        >
          .CSV
        </button>
        {onExportTsv && (
          <button
            type="button"
            className="mf-btn-mini"
            disabled={bucket.count === 0}
            onClick={() => onExportTsv(bucket.id)}
          >
            .TSV
          </button>
        )}
      </div>
    </article>
  );
}
