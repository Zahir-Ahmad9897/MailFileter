"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ENGINE_VERSION } from "@/lib/rules";

export default function DocsPage() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const curlFilter = `curl -X POST http://localhost:3000/api/filter \\
  -H "Content-Type: application/json" \\
  -d '{
    "rawText": "user@gmail.com\\nsarah@yahoo.com\\nalex@mit.edu\\ncontact@stripe.com",
    "fileName": "leads.txt",
    "options": {
      "deduplicate": true,
      "stripWrappers": true,
      "lowercaseOutput": true,
      "stripPlusAliases": false,
      "isolateSecondaryWebmail": true
    }
  }'`;

  const curlExport = `curl -X POST http://localhost:3000/api/export \\
  -H "Content-Type: application/json" \\
  -d '{
    "format": "zip",
    "result": { /* ...SegmentationResult from /api/filter... */ }
  }' \\
  --output segmented_leads.zip`;

  const curlHealth = `curl http://localhost:3000/api/health`;

  return (
    <div className="mf-docs-container">
      {/* Header */}
      <div className="mf-page-hero">
        <span className="mf-simple-pill">
          📖 Developer Documentation &amp; REST API
        </span>
        <h1 className="mf-rules-heading">MailFilter Studio API Reference</h1>
        <p className="mf-rules-sub">
          Automate deterministic email domain segmentation, RFC cleaning, and zip bundle generation directly in your backend pipelines or CI/CD jobs.
        </p>
      </div>

      {/* Quick Specs */}
      <div className="mf-docs-specs-grid">
        <div className="mf-spec-item">
          <span className="mf-spec-label">Engine Version</span>
          <span className="mf-spec-val">v{ENGINE_VERSION}</span>
        </div>
        <div className="mf-spec-item">
          <span className="mf-spec-label">Payload Limit (Serverless)</span>
          <span className="mf-spec-val">&lt;= 3.8 MB (HTTP POST)</span>
        </div>
        <div className="mf-spec-item">
          <span className="mf-spec-label">Large Dumps (&gt; 3.8 MB)</span>
          <span className="mf-spec-val">Client Web Worker Turbo Mode</span>
        </div>
        <div className="mf-spec-item">
          <span className="mf-spec-label">Data Retention</span>
          <span className="mf-spec-val">Zero (Strictly In-Memory)</span>
        </div>
      </div>

      {/* Endpoint 1: POST /api/filter */}
      <section className="mf-docs-section">
        <div className="mf-docs-endpoint-badge">
          <span className="mf-http-method mf-method-post">POST</span>
          <span className="mf-http-path">/api/filter</span>
        </div>
        <p className="mf-docs-text">
          Executes the complete 5-stage deterministic email segmentation engine. Strips wrappers, validates RFC syntax, eliminates duplicates, cascades through P1–P8 provider rules, and returns full telemetry and bucket previews.
        </p>

        <h4 className="mf-docs-subheading">Example cURL Request</h4>
        <div className="mf-code-box">
          <div className="mf-code-box-header">
            <span>bash / curl</span>
            <button
              type="button"
              className="mf-copy-btn"
              onClick={() => handleCopy("curl-filter", curlFilter)}
            >
              {copiedId === "curl-filter" ? "Copied! ✓" : "Copy Code"}
            </button>
          </div>
          <pre className="mf-code-pre">
            <code>{curlFilter}</code>
          </pre>
        </div>

        <h4 className="mf-docs-subheading">Request Body Schema</h4>
        <div className="mf-table-wrapper">
          <table className="mf-simple-table">
            <thead>
              <tr>
                <th>Field</th>
                <th>Type</th>
                <th>Required</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>rawText</code></td>
                <td><code>string</code></td>
                <td>Yes</td>
                <td>Raw email stream, delimited by newlines, commas, semicolons, or mixed content.</td>
              </tr>
              <tr>
                <td><code>fileName</code></td>
                <td><code>string</code></td>
                <td>No</td>
                <td>Optional tracking filename in telemetry reports (default: <code>direct-stream.txt</code>).</td>
              </tr>
              <tr>
                <td><code>options.deduplicate</code></td>
                <td><code>boolean</code></td>
                <td>No</td>
                <td>Remove duplicate canonical email entries (default: <code>true</code>).</td>
              </tr>
              <tr>
                <td><code>options.stripWrappers</code></td>
                <td><code>boolean</code></td>
                <td>No</td>
                <td>Strip <code>&lt;user@domain&gt;</code>, quotes, and <code>mailto:</code> wrappers (default: <code>true</code>).</td>
              </tr>
              <tr>
                <td><code>options.stripPlusAliases</code></td>
                <td><code>boolean</code></td>
                <td>No</td>
                <td>Strip sub-addressing such as <code>user+promo@gmail.com</code> &rarr; <code>user@gmail.com</code> (default: <code>false</code>).</td>
              </tr>
              <tr>
                <td><code>options.isolateSecondaryWebmail</code></td>
                <td><code>boolean</code></td>
                <td>No</td>
                <td>Route Proton, Zoho, GMX, Yandex into P8 Other instead of P6 Corporate (default: <code>true</code>).</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Endpoint 2: POST /api/export */}
      <section className="mf-docs-section">
        <div className="mf-docs-endpoint-badge">
          <span className="mf-http-method mf-method-post">POST</span>
          <span className="mf-http-path">/api/export</span>
        </div>
        <p className="mf-docs-text">
          Generates formatted exports from a previous <code>SegmentationResult</code> object. Supports individual bucket <code>.txt</code> lists, CSVs, and an uncompressed pure-TypeScript <code>.ZIP</code> master bundle.
        </p>

        <h4 className="mf-docs-subheading">Example cURL Request</h4>
        <div className="mf-code-box">
          <div className="mf-code-box-header">
            <span>bash / curl</span>
            <button
              type="button"
              className="mf-copy-btn"
              onClick={() => handleCopy("curl-export", curlExport)}
            >
              {copiedId === "curl-export" ? "Copied! ✓" : "Copy Code"}
            </button>
          </div>
          <pre className="mf-code-pre">
            <code>{curlExport}</code>
          </pre>
        </div>
      </section>

      {/* Endpoint 3: GET /api/health */}
      <section className="mf-docs-section">
        <div className="mf-docs-endpoint-badge">
          <span className="mf-http-method mf-method-get">GET</span>
          <span className="mf-http-path">/api/health</span>
        </div>
        <p className="mf-docs-text">
          Returns runtime operational telemetry, engine version, total rule buckets count, and active timestamp.
        </p>

        <div className="mf-code-box">
          <div className="mf-code-box-header">
            <span>bash / curl</span>
            <button
              type="button"
              className="mf-copy-btn"
              onClick={() => handleCopy("curl-health", curlHealth)}
            >
              {copiedId === "curl-health" ? "Copied! ✓" : "Copy Code"}
            </button>
          </div>
          <pre className="mf-code-pre">
            <code>{curlHealth}</code>
          </pre>
        </div>
      </section>

      {/* Footer Navigation */}
      <div className="mf-page-footer-nav">
        <Link href="/" className="mf-btn mf-btn-secondary">
          &larr; Quick Clean
        </Link>
        <Link href="/workbench" className="mf-btn mf-btn-primary">
          Launch Studio Workbench &rarr;
        </Link>
      </div>
    </div>
  );
}
