"use client";

import React, { useCallback, useId, useRef, useState } from "react";
import Link from "next/link";
import { useMailFilterEngine } from "@/hooks/useMailFilterEngine";
import {
  buildBucketCsv,
  buildBucketTxt,
  buildCleanJson,
  buildRejectedCsv,
  buildRejectedJson,
  buildRejectedTxt,
  buildMasterZipBytes,
} from "@/lib/exporters";
import { extractTextFromFile } from "@/lib/fileParser";
import { SAMPLE_EMAIL_DATASET } from "@/lib/sampleData";

// ─── Helpers ────────────────────────────────────────────────────────────────

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function downloadText(content: string, filename: string, mime: string): void {
  triggerDownload(new Blob([content], { type: `${mime};charset=utf-8` }), filename);
}

// Accepted file formats — plaintext, structured data, office docs, PDF
const ACCEPTED_FILE_TYPES =
  ".txt,.csv,.tsv,.log,.json,.xml,.html,.pdf,.doc,.docx,.xls,.xlsx,.ods,.odt,.rtf,.list";

// ─── Component ───────────────────────────────────────────────────────────────

export function SimpleCleaner() {
  const [inputText, setInputText]   = useState<string>("");
  const [activeTab, setActiveTab]   = useState<"clean" | "rejected">("clean");
  const [copied,    setCopied]      = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [fileLabel, setFileLabel]   = useState<string>("");
  const fileInputId = useId();
  const dropRef     = useRef<HTMLDivElement>(null);

  const {
    result,
    isProcessing,
    errorMessage,
    progress,
    abortRun,
    executeSegmentation,
    resetResults,
  } = useMailFilterEngine();

  // ── Process a File object ──────────────────────────────────────────────────
  const processFile = useCallback(
    async (file: File) => {
      setFileLabel(`${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
      const { text, formatLabel } = await extractTextFromFile(file);
      setInputText(text);
      void executeSegmentation(text, `${file.name}_cleaned.txt`);
      console.info(`[SimpleCleaner] Loaded ${formatLabel} file: ${file.name}`);
    },
    [executeSegmentation]
  );

  // ── <input> file picker ────────────────────────────────────────────────────
  const handleFileInput = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      await processFile(file);
      // reset input so same file can be re-picked
      e.target.value = "";
    },
    [processFile]
  );

  // ── Drag & Drop ────────────────────────────────────────────────────────────
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) await processFile(file);
    },
    [processFile]
  );

  // ── Sample data ────────────────────────────────────────────────────────────
  const handleLoadSample = useCallback(() => {
    setInputText(SAMPLE_EMAIL_DATASET);
    setFileLabel("sample_leads.txt");
    void executeSegmentation(SAMPLE_EMAIL_DATASET, "sample_leads.txt");
  }, [executeSegmentation]);

  // ── Clean from textarea ────────────────────────────────────────────────────
  const handleClean = useCallback(() => {
    if (!inputText.trim()) return;
    void executeSegmentation(inputText, "clean-list.txt");
  }, [executeSegmentation, inputText]);

  // ── Clear ─────────────────────────────────────────────────────────────────
  const handleClear = useCallback(() => {
    setInputText("");
    setFileLabel("");
    resetResults();
  }, [resetResults]);

  // ── Copy clean list ────────────────────────────────────────────────────────
  const cleanEmails = result ? result.records.map((r) => r.email) : [];

  const handleCopyClean = useCallback(() => {
    if (cleanEmails.length === 0) return;
    void navigator.clipboard.writeText(cleanEmails.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [cleanEmails]);

  // ── Clean export handlers ──────────────────────────────────────────────────
  const handleCleanTxt = useCallback(() => {
    if (!result) return;
    downloadText(buildBucketTxt(result, "all"), "clean_emails.txt", "text/plain");
  }, [result]);

  const handleCleanCsv = useCallback(() => {
    if (!result) return;
    downloadText(buildBucketCsv(result, "all"), "clean_emails.csv", "text/csv");
  }, [result]);

  const handleCleanJson = useCallback(() => {
    if (!result) return;
    downloadText(buildCleanJson(result), "clean_emails.json", "application/json");
  }, [result]);

  // ── Rejected export handlers ───────────────────────────────────────────────
  const handleRejectedTxt = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedTxt(result), "rejected_emails.txt", "text/plain");
  }, [result]);

  const handleRejectedCsv = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedCsv(result), "rejected_emails.csv", "text/csv");
  }, [result]);

  const handleRejectedJson = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedJson(result), "rejected_emails.json", "application/json");
  }, [result]);

  // ── Full ZIP export ────────────────────────────────────────────────────────
  const handleDownloadZip = useCallback(async () => {
    if (!result) return;
    const zipBytes = await buildMasterZipBytes(result);
    triggerDownload(
      new Blob([zipBytes as unknown as BlobPart], { type: "application/zip" }),
      "mailfilter_export.zip"
    );
  }, [result]);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="mf-simple-container">
      {/* ── Hero Header ─────────────────────────────────────────────────── */}
      <div className="mf-simple-hero">
        <span className="mf-simple-pill">
          ⚡ 1-Click Fast Email Cleaner &amp; Deduplicator
        </span>
        <h1 className="mf-simple-heading">Clean Your Email List in Seconds</h1>
        <p className="mf-simple-lead">
          Paste contacts, upload any file (PDF, Word, Excel, CSV…) or drag &amp; drop.
          We strip duplicates, remove disposable burner accounts, tag role inboxes,
          and return a deliverable list — 100% in your browser.
        </p>
      </div>

      {/* ── Step 1: Upload Zone ──────────────────────────────────────────── */}
      <div className="mf-simple-card">
        <div className="mf-simple-card-header">
          <div className="mf-simple-card-title-group">
            <span className="mf-simple-step-num">Step 1</span>
            <span className="mf-simple-card-title">Upload or Paste Your Email List</span>
          </div>

          <div className="mf-simple-quick-actions">
            <button
              type="button"
              className="mf-btn-pill mf-btn-pill-subtle"
              onClick={handleLoadSample}
            >
              Load Example
            </button>
            {inputText && (
              <button
                type="button"
                className="mf-btn-pill mf-btn-pill-danger"
                onClick={handleClear}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* ── Large Upload Drop Zone ─────────────────────────────────────── */}
        <div
          ref={dropRef}
          className={`mf-upload-zone${isDragging ? " mf-upload-zone-drag" : ""}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <label htmlFor={fileInputId} className="mf-upload-zone-inner">
            <div className="mf-upload-icon" aria-hidden="true">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            </div>
            <span className="mf-upload-primary-label">
              Click to upload or drag &amp; drop
            </span>
            <span className="mf-upload-formats-label">
              TXT · CSV · JSON · PDF · DOC · DOCX · XLS · XLSX · ODS · ODT · RTF · XML · HTML
            </span>
            {fileLabel && (
              <span className="mf-upload-file-name">📎 {fileLabel}</span>
            )}
          </label>
          <input
            id={fileInputId}
            type="file"
            accept={ACCEPTED_FILE_TYPES}
            onChange={handleFileInput}
            className="mf-sr-only"
          />
        </div>

        {/* ── Paste Textarea ─────────────────────────────────────────────── */}
        <div className="mf-simple-divider">
          <span>or paste emails below</span>
        </div>

        <div className="mf-simple-input-area">
          <textarea
            id="simple-textarea"
            className="mf-simple-textarea"
            rows={8}
            placeholder="Paste raw emails here — one per line, comma-separated, or buried in messy text…"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
        </div>

        {/* ── Streaming Progress Bar ─────────────────────────────────────── */}
        {isProcessing && (
          <div className="mf-worker-progress-box">
            <div className="mf-progress-header">
              <div className="mf-progress-label">
                <span className="mf-status-dot-pulse" aria-hidden="true" />
                <strong>
                  {progress
                    ? `Turbo Cleaning (${progress.percent.toFixed(1)}%)`
                    : "Cleaning & Validating..."}
                </strong>
              </div>
              {progress && (
                <span className="mf-progress-speed">
                  {progress.liveTokensPerSec.toLocaleString()} tokens/sec &middot;{" "}
                  {(progress.bytesProcessed / (1024 * 1024)).toFixed(2)} MB of{" "}
                  {(progress.totalBytes / (1024 * 1024)).toFixed(2)} MB
                </span>
              )}
            </div>
            <div className="mf-progress-track">
              <div
                className="mf-progress-fill"
                style={{ width: `${progress ? progress.percent : 100}%` }}
              />
            </div>
          </div>
        )}

        {/* ── Action Row ────────────────────────────────────────────────── */}
        <div className="mf-simple-action-row">
          <div className="mf-action-buttons-group">
            <button
              type="button"
              className="mf-simple-submit-btn"
              onClick={handleClean}
              disabled={isProcessing || !inputText.trim()}
            >
              {isProcessing ? (
                <>
                  <span className="mf-spinner" aria-hidden="true" />
                  Cleaning &amp; Validating…
                </>
              ) : (
                <>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Clean Emails Now
                </>
              )}
            </button>
            {isProcessing && (
              <button
                type="button"
                className="mf-btn-pill mf-btn-pill-danger"
                onClick={abortRun}
              >
                ✕ Cancel Run
              </button>
            )}
          </div>
          <span className="mf-simple-privacy-note">
            🔒 Runs entirely in your browser — zero data leaves your device.
          </span>
        </div>

        {errorMessage && (
          <div className="mf-simple-error-banner" role="alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* ── Results ───────────────────────────────────────────────────────── */}
      {result && (
        <div className="mf-simple-results-section">
          {/* ── Stat Cards ─────────────────────────────────────────────── */}
          <div className="mf-simple-stats-grid">
            <div className="mf-simple-stat-box mf-stat-valid">
              <span className="mf-stat-label">✅ Clean Emails</span>
              <span className="mf-stat-value">{result.telemetry.validUniqueCount.toLocaleString()}</span>
              <span className="mf-stat-sub">Ready to send</span>
            </div>
            <div className="mf-simple-stat-box mf-stat-dupes">
              <span className="mf-stat-label">🔁 Duplicates Removed</span>
              <span className="mf-stat-value">{result.telemetry.duplicatesRemoved.toLocaleString()}</span>
              <span className="mf-stat-sub">Unique only kept</span>
            </div>
            <div className="mf-simple-stat-box mf-stat-rejected">
              <span className="mf-stat-label">🚫 Invalid / Rejected</span>
              <span className="mf-stat-value">{result.telemetry.rejectedMalformedCount.toLocaleString()}</span>
              <span className="mf-stat-sub">Burner &amp; syntax errors</span>
            </div>
          </div>

          {/* ── Tab selector ───────────────────────────────────────────── */}
          <div className="mf-simple-output-card">
            <div className="mf-simple-output-header">
              <div className="mf-simple-tabs">
                <button
                  type="button"
                  className={`mf-simple-tab-btn${activeTab === "clean" ? " mf-simple-tab-active" : ""}`}
                  onClick={() => setActiveTab("clean")}
                >
                  ✅ Clean ({result.telemetry.validUniqueCount})
                </button>
                <button
                  type="button"
                  className={`mf-simple-tab-btn${activeTab === "rejected" ? " mf-simple-tab-active" : ""}`}
                  onClick={() => setActiveTab("rejected")}
                >
                  ⚠️ Rejected ({result.telemetry.rejectedMalformedCount})
                </button>
              </div>

              {/* Copy button */}
              {activeTab === "clean" && cleanEmails.length > 0 && (
                <button
                  type="button"
                  className="mf-btn mf-btn-secondary mf-btn-sm"
                  onClick={handleCopyClean}
                >
                  {copied ? "Copied! ✓" : "Copy All"}
                </button>
              )}
            </div>

            {/* ── Clean list preview ─────────────────────────────────── */}
            {activeTab === "clean" && (
              <div className="mf-simple-preview-box">
                {cleanEmails.length === 0 ? (
                  <p className="mf-empty-notice">No valid clean emails found in this input.</p>
                ) : (
                  <ol className="mf-simple-list">
                    {cleanEmails.map((email, idx) => (
                      <li key={`${email}-${idx}`} className="mf-simple-list-item">
                        <span className="mf-simple-list-num">{idx + 1}</span>
                        <span className="mf-simple-list-email">{email}</span>
                        <div className="mf-simple-tag-row">
                          {result.records[idx]?.isRoleAccount && (
                            <span className="mf-tag-role">ROLE</span>
                          )}
                          <span className="mf-simple-list-bucket">
                            {result.records[idx]?.bucketId.toUpperCase()}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}

            {/* ── Rejected list preview ──────────────────────────────── */}
            {activeTab === "rejected" && (
              <div className="mf-simple-preview-box">
                {result.rejected.length === 0 ? (
                  <p className="mf-empty-notice">Great! Zero syntax errors or disposable entries.</p>
                ) : (
                  <table className="mf-simple-table">
                    <thead>
                      <tr>
                        <th>Line</th>
                        <th>Original Input</th>
                        <th>Reason Filtered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.rejected.map((rej, idx) => (
                        <tr key={`${rej.rawToken}-${idx}`}>
                          <td className="mf-font-mono">{rej.lineNumber}</td>
                          <td className="mf-font-mono mf-token-cell">{rej.rawToken || "(empty)"}</td>
                          <td>
                            <span className="mf-rejected-badge">{rej.reasonCode}</span>
                            <span className="mf-rejected-detail">{rej.reasonDetail}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>

          {/* ── Step 2: Export Section ─────────────────────────────────────── */}
          <div className="mf-simple-card mf-export-card">
            <div className="mf-simple-card-header">
              <div className="mf-simple-card-title-group">
                <span className="mf-simple-step-num">Step 2</span>
                <span className="mf-simple-card-title">Export Your Results</span>
              </div>
            </div>

            {/* Clean Email Exports */}
            <div className="mf-export-group">
              <div className="mf-export-group-label">
                <span className="mf-export-group-icon">✅</span>
                <strong>Clean Emails</strong>
                <span className="mf-export-group-count">
                  {result.telemetry.validUniqueCount.toLocaleString()} addresses
                </span>
              </div>
              <div className="mf-export-buttons">
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-txt"
                  onClick={handleCleanTxt}
                  disabled={cleanEmails.length === 0}
                >
                  <span className="mf-export-btn-ext">.TXT</span>
                  <span className="mf-export-btn-desc">Plain text, one per line</span>
                </button>
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-csv"
                  onClick={handleCleanCsv}
                  disabled={cleanEmails.length === 0}
                >
                  <span className="mf-export-btn-ext">.CSV</span>
                  <span className="mf-export-btn-desc">With bucket &amp; rule columns</span>
                </button>
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-json"
                  onClick={handleCleanJson}
                  disabled={cleanEmails.length === 0}
                >
                  <span className="mf-export-btn-ext">.JSON</span>
                  <span className="mf-export-btn-desc">Structured with metadata</span>
                </button>
              </div>
            </div>

            {/* Rejected Email Exports */}
            <div className="mf-export-group">
              <div className="mf-export-group-label">
                <span className="mf-export-group-icon">🚫</span>
                <strong>Rejected Emails</strong>
                <span className="mf-export-group-count">
                  {result.telemetry.rejectedMalformedCount.toLocaleString()} addresses
                </span>
              </div>
              <div className="mf-export-buttons">
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-txt"
                  onClick={handleRejectedTxt}
                  disabled={result.rejected.length === 0}
                >
                  <span className="mf-export-btn-ext">.TXT</span>
                  <span className="mf-export-btn-desc">Raw rejected tokens</span>
                </button>
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-csv"
                  onClick={handleRejectedCsv}
                  disabled={result.rejected.length === 0}
                >
                  <span className="mf-export-btn-ext">.CSV</span>
                  <span className="mf-export-btn-desc">With reason codes</span>
                </button>
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-json"
                  onClick={handleRejectedJson}
                  disabled={result.rejected.length === 0}
                >
                  <span className="mf-export-btn-ext">.JSON</span>
                  <span className="mf-export-btn-desc">Full rejection details</span>
                </button>
              </div>
            </div>

            {/* Full ZIP */}
            <div className="mf-export-zip-row">
              <button
                type="button"
                className="mf-export-zip-btn"
                onClick={handleDownloadZip}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                Download Everything (.ZIP with Deflate compression)
              </button>
            </div>
          </div>

          {/* ── Pro Mode Promo ─────────────────────────────────────────────── */}
          <div className="mf-simple-pro-banner">
            <div className="mf-pro-banner-content">
              <h3>Need P0 Custom Targets, MX Verification &amp; 60 FPS Telemetry?</h3>
              <p>
                The <strong>Studio Workbench</strong> adds custom P0 priority rules,
                MX domain resolution, 250 k+ row virtual scroll, and granular provider
                export bundles.
              </p>
            </div>
            <Link href="/workbench" className="mf-btn mf-btn-primary">
              Open Studio Workbench &rarr;
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
