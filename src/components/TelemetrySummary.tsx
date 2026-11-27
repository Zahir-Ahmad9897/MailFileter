"use client";

import React from "react";
import type { BucketId, SegmentationResult } from "@/types/mailfilter";

interface TelemetrySummaryProps {
  result: SegmentationResult;
  selectedBucket: BucketId | "all";
  onSelectBucket: (bucketId: BucketId | "all") => void;
  onDownloadMasterZip: () => void;
  onDownloadMasterCsv: () => void;
  onDownloadMasterTsv?: () => void;
  onDownloadMasterJson?: () => void;
  onDownloadRejectedCsv: () => void;
}

export function TelemetrySummary({
  result,
  selectedBucket,
  onSelectBucket,
  onDownloadMasterZip,
  onDownloadMasterCsv,
  onDownloadMasterTsv,
  onDownloadMasterJson,
  onDownloadRejectedCsv,
}: TelemetrySummaryProps) {
  const { telemetry, orderedBuckets } = result;

  return (
    <section className="mf-card mf-telemetry-section" aria-label="Segmentation Telemetry Summary">
      <div className="mf-section-header">
        <div>
          <span className="mf-eyebrow">STAGE 05 — EXECUTION TELEMETRY & BUNDLE EXPORT</span>
          <h2 className="mf-section-title">Segmentation Audit & Distribution</h2>
        </div>

        <div className="mf-export-toolbar">
          <button
            type="button"
            className="mf-btn mf-btn-primary"
            onClick={onDownloadMasterZip}
          >
            Download Full .ZIP Bundle
          </button>
          <button
            type="button"
            className="mf-btn mf-btn-secondary"
            onClick={onDownloadMasterCsv}
          >
            Master .CSV
          </button>
          {onDownloadMasterTsv && (
            <button
              type="button"
              className="mf-btn mf-btn-secondary"
              onClick={onDownloadMasterTsv}
            >
              Master .TSV
            </button>
          )}
          {onDownloadMasterJson && (
            <button
              type="button"
              className="mf-btn mf-btn-secondary"
              onClick={onDownloadMasterJson}
            >
              Master .JSON
            </button>
          )}
          {telemetry.rejectedMalformedCount > 0 && (
            <button
              type="button"
              className="mf-btn mf-btn-ghost"
              onClick={onDownloadRejectedCsv}
            >
              Rejected Audit ({telemetry.rejectedMalformedCount})
            </button>
          )}
        </div>
      </div>

      {/* 5-KPI Telemetry Strip */}
      <div className="mf-kpi-grid">
        <div className="mf-kpi-box">
          <span className="mf-kpi-label">VALID UNIQUE LEADS</span>
          <strong className="mf-kpi-value">
            {telemetry.validUniqueCount.toLocaleString()}
          </strong>
          <span className="mf-kpi-sub">
            from {telemetry.totalTokensScanned.toLocaleString()} tokens scanned
          </span>
        </div>

        <div className="mf-kpi-box">
          <span className="mf-kpi-label">CORPORATE B2B SHARE</span>
          <strong className="mf-kpi-value">{telemetry.corporateSharePct}%</strong>
          <span className="mf-kpi-sub">
            {result.buckets.corporate.count.toLocaleString()} custom business leads
          </span>
        </div>

        <div className="mf-kpi-box">
          <span className="mf-kpi-label">CONSUMER WEBMAIL</span>
          <strong className="mf-kpi-value">{telemetry.consumerWebmailSharePct}%</strong>
          <span className="mf-kpi-sub">
            Gmail, Yahoo, Outlook, iCloud, AOL & P8
          </span>
        </div>

        <div className="mf-kpi-box">
          <span className="mf-kpi-label">HYGIENE REMOVALS</span>
          <strong className="mf-kpi-value">
            {(telemetry.duplicatesRemoved + telemetry.rejectedMalformedCount).toLocaleString()}
          </strong>
          <span className="mf-kpi-sub">
            {telemetry.duplicatesRemoved} dupes · {telemetry.rejectedMalformedCount} malformed
          </span>
        </div>

        <div className="mf-kpi-box">
          <span className="mf-kpi-label">PIPELINE VELOCITY</span>
          <strong className="mf-kpi-value">{telemetry.durationMs} ms</strong>
          <span className="mf-kpi-sub">
            {telemetry.throughputPerSec.toLocaleString()} tokens/sec ·{" "}
            {telemetry.uniqueDomainsCount} domains
          </span>
        </div>
      </div>

      {/* Interactive Proportional Stacked Bar */}
      <div className="mf-dist-wrapper">
        <div className="mf-dist-header">
          <span>Proportional Domain Share (Click segment to isolate in inspector)</span>
          {selectedBucket !== "all" && (
            <button
              type="button"
              className="mf-link-btn"
              onClick={() => onSelectBucket("all")}
            >
              Show All Buckets
            </button>
          )}
        </div>

        <div className="mf-stacked-bar" role="group" aria-label="Domain share bar">
          {orderedBuckets
            .filter((b) => b.count > 0)
            .map((bucket) => (
              <button
                key={bucket.id}
                type="button"
                title={`${bucket.priority} ${bucket.label}: ${bucket.count} (${bucket.shareOfValidPct}%)`}
                onClick={() =>
                  onSelectBucket(selectedBucket === bucket.id ? "all" : bucket.id)
                }
                className={`mf-stacked-segment ${
                  selectedBucket === bucket.id ? "is-selected" : ""
                }`}
                style={{
                  width: `${Math.max(bucket.shareOfValidPct, 2.5)}%`,
                  backgroundColor: bucket.accentHex,
                }}
              >
                {bucket.shareOfValidPct >= 8 ? `${bucket.shortLabel} ${bucket.shareOfValidPct}%` : ""}
              </button>
            ))}
        </div>
      </div>
    </section>
  );
}
