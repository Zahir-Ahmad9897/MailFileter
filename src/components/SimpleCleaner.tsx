"use client";

import React, { useCallback, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DeliverabilityPanel } from "@/components/DeliverabilityPanel";
import { useMailFilterEngine } from "@/hooks/useMailFilterEngine";
import {
  buildBucketCsv,
  buildBucketHtml,
  buildBucketTsv,
  buildBucketTxt,
  buildBucketXml,
  buildCleanJson,
  buildMasterZipBytes,
  buildRejectedCsv,
  buildRejectedHtml,
  buildRejectedJson,
  buildRejectedTsv,
  buildRejectedTxt,
  buildRejectedXml,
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

// Universal accepted file formats
const ACCEPTED_FILE_TYPES =
  ".txt,.csv,.tsv,.tab,.log,.json,.xml,.html,.htm,.pdf,.doc,.docx,.xls,.xlsx,.ods,.odt,.rtf,.list";

// ─── Component ───────────────────────────────────────────────────────────────

export function SimpleCleaner() {
  const [inputText, setInputText]   = useState<string>("");
  const [activeTab, setActiveTab]   = useState<"clean" | "rejected">("clean");
  const [copied,    setCopied]      = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [fileLabel, setFileLabel]   = useState<string>("");
  const [detectedFormat, setDetectedFormat] = useState<string>("");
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

  // ── Process any uploaded File object ───────────────────────────────────────
  const processFile = useCallback(
    async (file: File) => {
      const { text, formatLabel } = await extractTextFromFile(file);
      setFileLabel(`${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
      setDetectedFormat(formatLabel);
      setInputText(text);
      void executeSegmentation(text, `${file.name}_cleaned.txt`);
    },
    [executeSegmentation]
  );

  // ── <input> file picker ────────────────────────────────────────────────────
  const handleFileInput = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      await processFile(file);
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
    setDetectedFormat("TXT");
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
    setDetectedFormat("");
    resetResults();
  }, [resetResults]);

  // ── Copy clean list ────────────────────────────────────────────────────────
  // Memoized so its identity only changes with a new result (the verification panel resets on change).
  const cleanEmails = useMemo(() => (result ? result.records.map((r) => r.email) : []), [result]);

  // Everything address-like goes to the active/inactive check, including entries the cleaner
  // rejected (invalid syntax, disposable), so Active + Inactive + Unknown covers the whole file.
  // Cells without "@" (names, ids, headers) are not addresses and are left out.
  const verificationInputs = useMemo(() => {
    if (!result) return [];
    const rejectedAddresses = result.rejected
      .map((r) => r.rawToken.trim())
      .filter((t) => t.includes("@"));
    return [...cleanEmails, ...rejectedAddresses];
  }, [result, cleanEmails]);

  const handleCopyClean = useCallback(() => {
    if (cleanEmails.length === 0) return;
    void navigator.clipboard.writeText(cleanEmails.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [cleanEmails]);

  // ── Clean Export Handlers (6 Formats) ───────────────────────────────────────
  const handleCleanCsv = useCallback(() => {
    if (!result) return;
    downloadText(buildBucketCsv(result, "all"), "clean_leads.csv", "text/csv");
  }, [result]);

  const handleCleanTsv = useCallback(() => {
    if (!result) return;
    downloadText(buildBucketTsv(result, "all"), "clean_leads.tsv", "text/tab-separated-values");
  }, [result]);

  const handleCleanTxt = useCallback(() => {
    if (!result) return;
    downloadText(buildBucketTxt(result, "all"), "clean_emails.txt", "text/plain");
  }, [result]);

  const handleCleanJson = useCallback(() => {
    if (!result) return;
    downloadText(buildCleanJson(result), "clean_leads.json", "application/json");
  }, [result]);

  const handleCleanXml = useCallback(() => {
    if (!result) return;
    downloadText(buildBucketXml(result, "all"), "clean_leads.xml", "application/xml");
  }, [result]);

  const handleCleanHtml = useCallback(() => {
    if (!result) return;
    downloadText(buildBucketHtml(result, "all"), "clean_leads.html", "text/html");
  }, [result]);

  // ── Rejected Export Handlers (6 Formats) ────────────────────────────────────
  const handleRejectedCsv = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedCsv(result), "rejected_leads.csv", "text/csv");
  }, [result]);

  const handleRejectedTsv = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedTsv(result), "rejected_leads.tsv", "text/tab-separated-values");
  }, [result]);

  const handleRejectedTxt = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedTxt(result), "rejected_emails.txt", "text/plain");
  }, [result]);

  const handleRejectedJson = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedJson(result), "rejected_leads.json", "application/json");
  }, [result]);

  const handleRejectedXml = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedXml(result), "rejected_leads.xml", "application/xml");
  }, [result]);

  const handleRejectedHtml = useCallback(() => {
    if (!result) return;
    downloadText(buildRejectedHtml(result), "rejected_leads.html", "text/html");
  }, [result]);

  // ── Master Deflate ZIP Export ──────────────────────────────────────────────
  const handleDownloadZip = useCallback(async () => {
    if (!result) return;
    const zipBytes = await buildMasterZipBytes(result);
    triggerDownload(
      new Blob([zipBytes as unknown as BlobPart], { type: "application/zip" }),
      "mailfilter_complete_export.zip"
    );
  }, [result]);

  return (
    <div className="mf-simple-container">
      {/* ── Hero Header ─────────────────────────────────────────────────── */}
      <div className="mf-simple-hero">
        <h1 className="mf-simple-heading">Find Active vs Inactive Emails</h1>
        <p className="mf-simple-lead">
          Upload a contact list in any format (<strong>CSV, TSV, TXT, Excel, Word, PDF, JSON, XML</strong>).
          Each address is checked against its domain and mail server and sorted into
          <strong> Active</strong>, <strong>Inactive</strong> or <strong>Unknown</strong>, with a reason for every result.
          Duplicates, invalid and disposable addresses are removed along the way.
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
              Click to upload or drag &amp; drop any contact file
            </span>
            <div className="mf-upload-pills-row">
              <span className="mf-filetype-pill">CSV</span>
              <span className="mf-filetype-pill">TSV</span>
              <span className="mf-filetype-pill">TXT</span>
              <span className="mf-filetype-pill">JSON</span>
              <span className="mf-filetype-pill">XLSX / XLS</span>
              <span className="mf-filetype-pill">DOCX / DOC</span>
              <span className="mf-filetype-pill">PDF</span>
              <span className="mf-filetype-pill">XML / HTML</span>
            </div>
            {fileLabel && (
              <span className="mf-upload-file-name">
                📎 {fileLabel} {detectedFormat ? `[${detectedFormat}]` : ""}
              </span>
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
          <span>or paste emails / tab-delimited text below</span>
        </div>

        <div className="mf-simple-input-area">
          <textarea
            id="simple-textarea"
            className="mf-simple-textarea"
            rows={8}
            placeholder="Paste raw emails here — supports CSV rows, TSV tables, comma-separated lists, or raw email dumps…"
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
                  Reading &amp; cleaning list…
                </>
              ) : (
                <>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Check Emails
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
            🔒 Cleaning runs in your browser. The optional active/inactive check (Step 2) sends addresses to the server.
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
          {/* ── Step 2: Active vs Inactive (primary result, starts automatically) ── */}
          <DeliverabilityPanel emails={verificationInputs} stepLabel="Step 2" autoStart />

          <h2 className="mf-deliv-section-title">List cleaning details</h2>

          {/* ── Stat Cards ─────────────────────────────────────────────── */}
          <div className="mf-simple-stats-grid">
            <div className="mf-simple-stat-box mf-stat-valid">
              <span className="mf-stat-label">✅ Valid Clean Emails</span>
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
                  ✅ Clean Emails ({result.telemetry.validUniqueCount})
                </button>
                <button
                  type="button"
                  className={`mf-simple-tab-btn${activeTab === "rejected" ? " mf-simple-tab-active" : ""}`}
                  onClick={() => setActiveTab("rejected")}
                >
                  ⚠️ Rejected Entries ({result.telemetry.rejectedMalformedCount})
                </button>
              </div>

              {/* Copy button */}
              {activeTab === "clean" && cleanEmails.length > 0 && (
                <button
                  type="button"
                  className="mf-btn mf-btn-secondary mf-btn-sm"
                  onClick={handleCopyClean}
                >
                  {copied ? "Copied! ✓" : "Copy All Addresses"}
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
                        <th>Original Token</th>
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

          {/* ── Step 3: Multi-Format Export Section ────────────────────────── */}
          <div className="mf-simple-card mf-export-card">
            <div className="mf-simple-card-header">
              <div className="mf-simple-card-title-group">
                <span className="mf-simple-step-num">Step 3</span>
                <span className="mf-simple-card-title">Download Cleaned List (All Formats)</span>
              </div>
            </div>

            {/* Clean Email Exports (6 Formats) */}
            <div className="mf-export-group">
              <div className="mf-export-group-label">
                <span className="mf-export-group-icon">✅</span>
                <strong>Clean Emails ({result.telemetry.validUniqueCount.toLocaleString()})</strong>
                <span className="mf-export-group-count">Ready to send</span>
              </div>
              <div className="mf-export-buttons-grid">
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-csv"
                  onClick={handleCleanCsv}
                  disabled={cleanEmails.length === 0}
                  title="Comma-separated values spreadsheet"
                >
                  <span className="mf-export-btn-ext">.CSV</span>
                  <span className="mf-export-btn-desc">Comma-delimited</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-tsv"
                  onClick={handleCleanTsv}
                  disabled={cleanEmails.length === 0}
                  title="Tab-separated values for Excel or Sheets"
                >
                  <span className="mf-export-btn-ext">.TSV</span>
                  <span className="mf-export-btn-desc">Tab-delimited</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-txt"
                  onClick={handleCleanTxt}
                  disabled={cleanEmails.length === 0}
                  title="Plain text file, one per line"
                >
                  <span className="mf-export-btn-ext">.TXT</span>
                  <span className="mf-export-btn-desc">Line-separated</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-json"
                  onClick={handleCleanJson}
                  disabled={cleanEmails.length === 0}
                  title="Structured JSON records"
                >
                  <span className="mf-export-btn-ext">.JSON</span>
                  <span className="mf-export-btn-desc">Structured data</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-xml"
                  onClick={handleCleanXml}
                  disabled={cleanEmails.length === 0}
                  title="Standard XML document"
                >
                  <span className="mf-export-btn-ext">.XML</span>
                  <span className="mf-export-btn-desc">XML records</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-html"
                  onClick={handleCleanHtml}
                  disabled={cleanEmails.length === 0}
                  title="Standalone styled HTML table report"
                >
                  <span className="mf-export-btn-ext">.HTML</span>
                  <span className="mf-export-btn-desc">Web table report</span>
                </button>
              </div>
            </div>

            {/* Rejected Email Exports (6 Formats) */}
            <div className="mf-export-group">
              <div className="mf-export-group-label">
                <span className="mf-export-group-icon">🚫</span>
                <strong>Rejected Emails ({result.telemetry.rejectedMalformedCount.toLocaleString()})</strong>
                <span className="mf-export-group-count">Hygiene log</span>
              </div>
              <div className="mf-export-buttons-grid">
                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-csv"
                  onClick={handleRejectedCsv}
                  disabled={result.rejected.length === 0}
                  title="Rejected entries as CSV"
                >
                  <span className="mf-export-btn-ext">.CSV</span>
                  <span className="mf-export-btn-desc">Comma-delimited</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-tsv"
                  onClick={handleRejectedTsv}
                  disabled={result.rejected.length === 0}
                  title="Rejected entries as TSV"
                >
                  <span className="mf-export-btn-ext">.TSV</span>
                  <span className="mf-export-btn-desc">Tab-delimited</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-txt"
                  onClick={handleRejectedTxt}
                  disabled={result.rejected.length === 0}
                  title="Raw rejected tokens as TXT"
                >
                  <span className="mf-export-btn-ext">.TXT</span>
                  <span className="mf-export-btn-desc">Raw tokens</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-json"
                  onClick={handleRejectedJson}
                  disabled={result.rejected.length === 0}
                  title="Full rejection audit JSON"
                >
                  <span className="mf-export-btn-ext">.JSON</span>
                  <span className="mf-export-btn-desc">Structured data</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-xml"
                  onClick={handleRejectedXml}
                  disabled={result.rejected.length === 0}
                  title="Rejected audit XML"
                >
                  <span className="mf-export-btn-ext">.XML</span>
                  <span className="mf-export-btn-desc">XML records</span>
                </button>

                <button
                  type="button"
                  className="mf-export-btn mf-export-btn-html"
                  onClick={handleRejectedHtml}
                  disabled={result.rejected.length === 0}
                  title="Rejected audit HTML table"
                >
                  <span className="mf-export-btn-ext">.HTML</span>
                  <span className="mf-export-btn-desc">Web table report</span>
                </button>
              </div>
            </div>

            {/* Master ZIP Bundle */}
            <div className="mf-export-zip-row">
              <button
                type="button"
                className="mf-export-zip-btn"
                onClick={handleDownloadZip}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                Download Complete Package (.ZIP with CSV, TSV, TXT, JSON, XML &amp; HTML)
              </button>
            </div>
          </div>

          {/* ── Pro Mode Promo ─────────────────────────────────────────────── */}
          <div className="mf-simple-pro-banner">
            <div className="mf-pro-banner-content">
              <h3>Need P0 VIP Targets, Live MX Verification &amp; 60 FPS Telemetry?</h3>
              <p>
                The <strong>Studio Workbench</strong> adds custom P0 priority routing,
                instant MX DNS resolution, 250k+ row virtual table scrolling, and provider bucket cascades.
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
