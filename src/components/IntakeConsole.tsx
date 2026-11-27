"use client";

import React, { useCallback, useRef, useState } from "react";
import type { FilterOptions } from "@/types/mailfilter";
import type { LiveWorkerProgress } from "@/hooks/useMailFilterEngine";
import { extractTextFromFile } from "@/lib/fileParser";

interface IntakeConsoleProps {
  rawText: string;
  onRawTextChange: (val: string) => void;
  fileName: string;
  onFileLoaded: (content: string, name: string) => void;
  options: FilterOptions;
  onOptionsChange: (next: FilterOptions) => void;
  isProcessing: boolean;
  errorMessage: string | null;
  onRunFilter: () => void;
  progress?: LiveWorkerProgress | null;
  onAbortRun?: () => void;
}

export function IntakeConsole({
  rawText,
  onRawTextChange,
  fileName,
  onFileLoaded,
  options,
  onOptionsChange,
  isProcessing,
  errorMessage,
  onRunFilter,
  progress,
  onAbortRun,
}: IntakeConsoleProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isReadingStream, setIsReadingStream] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const lineCount = rawText.trim() ? rawText.split(/\r?\n/).length : 0;
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  const formattedSize =
    byteSize > 1024 * 1024
      ? `${(byteSize / (1024 * 1024)).toFixed(2)} MB (Turbo Worker)`
      : byteSize > 1024
      ? `${(byteSize / 1024).toFixed(1)} KB`
      : `${byteSize} B`;

  /**
   * Universal file intake supporting:
   * CSV, TSV, TXT, LOG, JSON, XML, HTML, PDF, DOCX, DOC, XLSX, XLS, ODS, ODT, RTF
   * Files <= 3.8 MB are parsed with format detection.
   * Large stream files (> 3.8 MB up to 100 MB–1 GB+) are chunked via TextDecoderStream.
   */
  const handleFile = useCallback(
    async (file: File) => {
      const fileNameLower = file.name.toLowerCase();
      const isBinaryDoc =
        fileNameLower.endsWith(".pdf") ||
        fileNameLower.endsWith(".docx") ||
        fileNameLower.endsWith(".doc") ||
        fileNameLower.endsWith(".xlsx") ||
        fileNameLower.endsWith(".xls") ||
        fileNameLower.endsWith(".ods") ||
        fileNameLower.endsWith(".odt") ||
        fileNameLower.endsWith(".rtf");

      if (isBinaryDoc) {
        setIsReadingStream(true);
        try {
          const { text } = await extractTextFromFile(file);
          onFileLoaded(text, file.name);
        } finally {
          setIsReadingStream(false);
        }
        return;
      }

      const fileSize = file.size;

      if (fileSize <= 3.8 * 1024 * 1024) {
        const { text } = await extractTextFromFile(file);
        onFileLoaded(text, file.name);
        return;
      }

      // Massive file stream reading (> 3.8 MB up to 100 MB–1 GB+)
      setIsReadingStream(true);
      try {
        if (typeof file.stream === "function" && typeof TextDecoderStream !== "undefined") {
          const stream = file.stream().pipeThrough(new TextDecoderStream());
          const reader = stream.getReader();
          let accumulated = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              accumulated += value;
            }
          }
          onFileLoaded(accumulated, file.name);
        } else {
          const text = await file.text();
          onFileLoaded(text, file.name);
        }
      } catch (err) {
        console.error("Chunked file streaming error:", err);
        const fallbackText = await file.text();
        onFileLoaded(fallbackText, file.name);
      } finally {
        setIsReadingStream(false);
      }
    },
    [onFileLoaded]
  );

  const onDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) {
        await handleFile(file);
      }
    },
    [handleFile]
  );

  const toggleOption = (key: keyof Pick<
    FilterOptions,
    | "deduplicate"
    | "stripWrappers"
    | "lowercaseOutput"
    | "stripPlusAliases"
    | "isolateSecondaryWebmail"
    | "excludeDisposableDomains"
    | "flagRoleAccounts"
  >) => {
    onOptionsChange({
      ...options,
      [key]: !options[key],
    });
  };

  return (
    <section className="mf-card mf-intake-section" aria-label="Data Intake & Hygiene Console">
      <div className="mf-intake-grid">
        {/* Left Column: File Dropzone + Raw Stream Editor */}
        <div className="mf-intake-left">
          <div className="mf-section-header">
            <div>
              <span className="mf-eyebrow">STAGE 01 — MULTI-FORMAT STREAM INTAKE</span>
              <h2 className="mf-section-title">Raw Lead Stream &amp; File Dropzone</h2>
            </div>
            <div className="mf-stream-stats">
              <span className="mf-mono-pill">{fileName}</span>
              <span className="mf-mono-pill">{lineCount.toLocaleString()} lines</span>
              <span className="mf-mono-pill">{formattedSize}</span>
            </div>
          </div>

          <div
            className={`mf-dropzone ${isDragging ? "is-dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.tsv,.tab,.log,.list,.json,.xml,.html,.htm,.pdf,.doc,.docx,.xls,.xlsx,.ods,.odt,.rtf"
              className="mf-sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await handleFile(f);
              }}
            />
            <div className="mf-dropzone-content">
              <strong>
                {isReadingStream
                  ? "Streaming chunked file stream (pipeThrough TextDecoderStream)..."
                  : "Drop any file: .CSV, .TSV, .TXT, .XLSX, .PDF, .DOCX, or .JSON"}
              </strong>
              <span>
                or click to browse &middot; Automatically parses spreadsheets, documents, XML &amp; tabular text &middot; Files &gt; 3.8 MB stream into Turbo Worker
              </span>
            </div>
          </div>

          <label htmlFor="mf-raw-stream" className="mf-sr-only">
            Paste raw email addresses
          </label>
          <textarea
            id="mf-raw-stream"
            className="mf-textarea"
            rows={10}
            value={rawText}
            onChange={(e) => onRawTextChange(e.target.value)}
            placeholder={
              "Paste newline, comma, semicolon, or angle-bracket wrapped email addresses...\nExample:\n" +
              '  "Jane Doe" <jane.doe@stripe.com>\n' +
              "  support@company.com, tempuser@mailinator.com, founder@gmail.com"
            }
          />

          {/* Live Streaming Worker Progress Bar & Abort Button */}
          {isProcessing && (
            <div className="mf-worker-progress-box">
              <div className="mf-progress-header">
                <div className="mf-progress-label">
                  <span className="mf-status-dot-pulse" aria-hidden="true" />
                  <strong>
                    {progress
                      ? `Turbo Worker Processing (${progress.percent.toFixed(1)}%)`
                      : "Processing Segmentation Pipeline..."}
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

              {onAbortRun && (
                <div className="mf-progress-actions">
                  <button
                    type="button"
                    className="mf-btn-pill mf-btn-pill-danger"
                    onClick={onAbortRun}
                  >
                    Abort / Cancel Run
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Hygiene Switches & Primary Execute Trigger */}
        <aside className="mf-intake-right">
          <div>
            <span className="mf-eyebrow">STAGE 02 — SANITIZATION &amp; HYGIENE RULES</span>
            <h3 className="mf-aside-title">Hygiene &amp; Routing Switches</h3>
          </div>

          <div className="mf-switch-list">
            <label className="mf-switch-row">
              <input
                type="checkbox"
                checked={options.deduplicate}
                onChange={() => toggleOption("deduplicate")}
              />
              <div>
                <strong>Canonical Deduplication</strong>
                <span>Eliminate case-insensitive duplicate addresses in O(1)</span>
              </div>
            </label>

            <label className="mf-switch-row">
              <input
                type="checkbox"
                checked={options.stripWrappers}
                onChange={() => toggleOption("stripWrappers")}
              />
              <div>
                <strong>Smart Wrapper &amp; Display Stripping</strong>
                <span>Extract clean addresses from &lt;user@domain&gt;, quotes &amp; mailto:</span>
              </div>
            </label>

            <label className="mf-switch-row">
              <input
                type="checkbox"
                checked={options.lowercaseOutput}
                onChange={() => toggleOption("lowercaseOutput")}
              />
              <div>
                <strong>Canonical Lowercase Output</strong>
                <span>Normalize mixed-case local-parts and domains to lowercase</span>
              </div>
            </label>

            <label className="mf-switch-row">
              <input
                type="checkbox"
                checked={options.excludeDisposableDomains}
                onChange={() => toggleOption("excludeDisposableDomains")}
              />
              <div>
                <strong>Exclude Disposable / Burner Domains</strong>
                <span>Filter out mailinator, tempmail, yopmail, sharklasers into audit</span>
              </div>
            </label>

            <label className="mf-switch-row">
              <input
                type="checkbox"
                checked={options.flagRoleAccounts}
                onChange={() => toggleOption("flagRoleAccounts")}
              />
              <div>
                <strong>Flag Role-Based Inboxes</strong>
                <span>Tag admin@, support@, sales@, info@, billing@ mailboxes</span>
              </div>
            </label>

            <label className="mf-switch-row">
              <input
                type="checkbox"
                checked={options.isolateSecondaryWebmail}
                onChange={() => toggleOption("isolateSecondaryWebmail")}
              />
              <div>
                <strong>Isolate Secondary Webmail (P8)</strong>
                <span>Keep Proton, Zoho, GMX &amp; Yandex out of Corporate B2B (P6)</span>
              </div>
            </label>

            <label className="mf-switch-row">
              <input
                type="checkbox"
                checked={options.stripPlusAliases}
                onChange={() => toggleOption("stripPlusAliases")}
              />
              <div>
                <strong>Strip Gmail +Tag Sub-Aliases</strong>
                <span>Collapse user+campaign@gmail.com to user@gmail.com</span>
              </div>
            </label>
          </div>

          {errorMessage && (
            <div className="mf-alert-error" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="mf-intake-actions-group">
            <button
              type="button"
              className="mf-btn mf-btn-primary mf-btn-execute"
              onClick={onRunFilter}
              disabled={isProcessing}
            >
              {isProcessing ? "Running Segmentation Pipeline..." : "Execute Domain Segmentation"}
            </button>
            {isProcessing && onAbortRun && (
              <button
                type="button"
                className="mf-btn mf-btn-secondary"
                onClick={onAbortRun}
              >
                Cancel Run
              </button>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
