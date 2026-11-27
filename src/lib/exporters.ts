import type { BucketId, SegmentationResult } from "@/types/mailfilter";
import { ENGINE_VERSION } from "./rules";

// ─── Cell Escaping Utilities ────────────────────────────────────────────────

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeTsvCell(value: string | number | boolean): string {
  return String(value).replace(/[\t\r\n]/g, " ");
}

function escapeXml(unsafe: string | number | boolean): string {
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ─── Clean Email Format Builders ────────────────────────────────────────────

export function buildBucketTxt(result: SegmentationResult, bucketId: BucketId | "all"): string {
  if (bucketId === "all") {
    return result.records.map((r) => r.email).join("\n");
  }
  return (result.buckets[bucketId]?.emails ?? []).join("\n");
}

export function buildBucketCsv(result: SegmentationResult, bucketId: BucketId | "all"): string {
  const header = "email,local_part,domain,bucket_id,priority,matched_rule,source_line,is_role_account,mx_status";
  const rows =
    bucketId === "all"
      ? result.records
      : result.records.filter((r) => r.bucketId === bucketId);

  const lines = rows.map((r) =>
    [
      escapeCsvCell(r.email),
      escapeCsvCell(r.localPart),
      escapeCsvCell(r.domain),
      escapeCsvCell(r.bucketId),
      escapeCsvCell(r.priority),
      escapeCsvCell(r.matchedRule),
      escapeCsvCell(r.sourceLine),
      escapeCsvCell(r.isRoleAccount ? "true" : "false"),
      escapeCsvCell(r.mxStatus ?? "unverified"),
    ].join(",")
  );

  return [header, ...lines].join("\n");
}

export function buildBucketTsv(result: SegmentationResult, bucketId: BucketId | "all"): string {
  const header = "email\tlocal_part\tdomain\tbucket_id\tpriority\tmatched_rule\tsource_line\tis_role_account\tmx_status";
  const rows =
    bucketId === "all"
      ? result.records
      : result.records.filter((r) => r.bucketId === bucketId);

  const lines = rows.map((r) =>
    [
      escapeTsvCell(r.email),
      escapeTsvCell(r.localPart),
      escapeTsvCell(r.domain),
      escapeTsvCell(r.bucketId),
      escapeTsvCell(r.priority),
      escapeTsvCell(r.matchedRule),
      escapeTsvCell(r.sourceLine),
      escapeTsvCell(r.isRoleAccount ? "true" : "false"),
      escapeTsvCell(r.mxStatus ?? "unverified"),
    ].join("\t")
  );

  return [header, ...lines].join("\n");
}

export function buildCleanJson(result: SegmentationResult): string {
  const data = result.records.map((r) => ({
    email: r.email,
    localPart: r.localPart,
    domain: r.domain,
    bucketId: r.bucketId,
    priority: r.priority,
    isRoleAccount: r.isRoleAccount,
    matchedRule: r.matchedRule,
    sourceLine: r.sourceLine,
    mxStatus: r.mxStatus ?? "unverified",
  }));
  return JSON.stringify(data, null, 2);
}

export function buildBucketXml(result: SegmentationResult, bucketId: BucketId | "all"): string {
  const rows =
    bucketId === "all"
      ? result.records
      : result.records.filter((r) => r.bucketId === bucketId);

  const recordsXml = rows
    .map(
      (r) =>
        `    <record>\n` +
        `      <email>${escapeXml(r.email)}</email>\n` +
        `      <localPart>${escapeXml(r.localPart)}</localPart>\n` +
        `      <domain>${escapeXml(r.domain)}</domain>\n` +
        `      <bucketId>${escapeXml(r.bucketId)}</bucketId>\n` +
        `      <priority>${escapeXml(r.priority)}</priority>\n` +
        `      <matchedRule>${escapeXml(r.matchedRule)}</matchedRule>\n` +
        `      <sourceLine>${escapeXml(r.sourceLine)}</sourceLine>\n` +
        `      <isRoleAccount>${r.isRoleAccount}</isRoleAccount>\n` +
        `      <mxStatus>${escapeXml(r.mxStatus ?? "unverified")}</mxStatus>\n` +
        `    </record>`
    )
    .join("\n");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<mailfilter engine="MailFilter Studio Next" version="${ENGINE_VERSION}" type="clean_leads" bucket="${bucketId}" count="${rows.length}">`,
    `  <records>`,
    recordsXml,
    `  </records>`,
    `</mailfilter>`,
  ].join("\n");
}

export function buildBucketHtml(result: SegmentationResult, bucketId: BucketId | "all"): string {
  const rows =
    bucketId === "all"
      ? result.records
      : result.records.filter((r) => r.bucketId === bucketId);

  const rowsHtml = rows
    .map(
      (r, idx) =>
        `        <tr>\n` +
        `          <td>${idx + 1}</td>\n` +
        `          <td><strong>${escapeXml(r.email)}</strong></td>\n` +
        `          <td>${escapeXml(r.domain)}</td>\n` +
        `          <td><span class="badge badge-bucket">${escapeXml(r.bucketId.toUpperCase())}</span></td>\n` +
        `          <td>${escapeXml(r.priority)}</td>\n` +
        `          <td>${r.isRoleAccount ? '<span class="badge badge-role">ROLE</span>' : "No"}</td>\n` +
        `          <td><span class="badge badge-mx">${escapeXml(r.mxStatus ?? "unverified")}</span></td>\n` +
        `        </tr>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Clean Leads Export — MailFilter Studio Next</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f5f2eb; color: #111215; padding: 2rem; margin: 0; }
    .container { max-width: 1200px; margin: 0 auto; background: #ffffff; padding: 2rem; border: 2px solid #111215; border-radius: 6px; box-shadow: 4px 4px 0 #111215; }
    h1 { margin-top: 0; font-size: 1.5rem; letter-spacing: -0.02em; }
    .meta { font-size: 0.85rem; color: #4a4741; margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #d6cfc0; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid #ede8dd; }
    th { background: #fafaf8; border-bottom: 2px solid #111215; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.05em; }
    tr:hover { background: #faf8f5; }
    .badge { display: inline-block; padding: 0.15rem 0.45rem; border-radius: 4px; font-size: 0.72rem; font-weight: 700; font-family: monospace; }
    .badge-bucket { background: #ede8dd; color: #111215; border: 1px solid #d6cfc0; }
    .badge-role { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }
    .badge-mx { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
  </style>
</head>
<body>
  <div class="container">
    <h1>MailFilter Studio Next &mdash; Clean Leads Export</h1>
    <div class="meta">Exported <strong>${rows.length.toLocaleString()}</strong> valid addresses &middot; Bucket: <strong>${bucketId.toUpperCase()}</strong> &middot; Generated at ${new Date().toISOString()}</div>
    <table>
      <thead>
        <tr><th>#</th><th>Email Address</th><th>Domain</th><th>Bucket</th><th>Priority</th><th>Role Inbox</th><th>MX Status</th></tr>
      </thead>
      <tbody>
${rowsHtml}
      </tbody>
    </table>
  </div>
</body>
</html>`;
}

// ─── Rejected Email Format Builders ─────────────────────────────────────────

export function buildRejectedTxt(result: SegmentationResult): string {
  return result.rejected.map((r) => r.rawToken || r.normalizedCandidate).join("\n");
}

export function buildRejectedCsv(result: SegmentationResult): string {
  const header = "line_number,raw_token,normalized_candidate,reason_code,reason_detail";
  const lines = result.rejected.map((rej) =>
    [
      escapeCsvCell(rej.lineNumber),
      escapeCsvCell(rej.rawToken),
      escapeCsvCell(rej.normalizedCandidate),
      escapeCsvCell(rej.reasonCode),
      escapeCsvCell(rej.reasonDetail),
    ].join(",")
  );
  return [header, ...lines].join("\n");
}

export function buildRejectedTsv(result: SegmentationResult): string {
  const header = "line_number\traw_token\tnormalized_candidate\treason_code\treason_detail";
  const lines = result.rejected.map((rej) =>
    [
      escapeTsvCell(rej.lineNumber),
      escapeTsvCell(rej.rawToken),
      escapeTsvCell(rej.normalizedCandidate),
      escapeTsvCell(rej.reasonCode),
      escapeTsvCell(rej.reasonDetail),
    ].join("\t")
  );
  return [header, ...lines].join("\n");
}

export function buildRejectedJson(result: SegmentationResult): string {
  return JSON.stringify(result.rejected, null, 2);
}

export function buildRejectedXml(result: SegmentationResult): string {
  const recordsXml = result.rejected
    .map(
      (rej) =>
        `    <rejected>\n` +
        `      <lineNumber>${escapeXml(rej.lineNumber)}</lineNumber>\n` +
        `      <rawToken>${escapeXml(rej.rawToken)}</rawToken>\n` +
        `      <normalizedCandidate>${escapeXml(rej.normalizedCandidate)}</normalizedCandidate>\n` +
        `      <reasonCode>${escapeXml(rej.reasonCode)}</reasonCode>\n` +
        `      <reasonDetail>${escapeXml(rej.reasonDetail)}</reasonDetail>\n` +
        `    </rejected>`
    )
    .join("\n");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<mailfilter engine="MailFilter Studio Next" version="${ENGINE_VERSION}" type="rejected_leads" count="${result.rejected.length}">`,
    `  <records>`,
    recordsXml,
    `  </records>`,
    `</mailfilter>`,
  ].join("\n");
}

export function buildRejectedHtml(result: SegmentationResult): string {
  const rowsHtml = result.rejected
    .map(
      (r) =>
        `        <tr>\n` +
        `          <td>${r.lineNumber}</td>\n` +
        `          <td><code>${escapeXml(r.rawToken || "(empty)")}</code></td>\n` +
        `          <td><span class="badge-err">${escapeXml(r.reasonCode)}</span></td>\n` +
        `          <td>${escapeXml(r.reasonDetail)}</td>\n` +
        `        </tr>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Rejected Leads Audit — MailFilter Studio Next</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f5f2eb; color: #111215; padding: 2rem; margin: 0; }
    .container { max-width: 1200px; margin: 0 auto; background: #ffffff; padding: 2rem; border: 2px solid #111215; border-radius: 6px; box-shadow: 4px 4px 0 #111215; }
    h1 { margin-top: 0; font-size: 1.5rem; color: #b91c1c; }
    .meta { font-size: 0.85rem; color: #4a4741; margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #d6cfc0; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid #ede8dd; }
    th { background: #fafaf8; border-bottom: 2px solid #111215; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.05em; }
    tr:hover { background: #fef2f2; }
    .badge-err { display: inline-block; background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; padding: 0.15rem 0.45rem; border-radius: 4px; font-size: 0.72rem; font-weight: 700; font-family: monospace; }
  </style>
</head>
<body>
  <div class="container">
    <h1>MailFilter Studio Next &mdash; Rejected Records Audit</h1>
    <div class="meta">Filtered <strong>${result.rejected.length.toLocaleString()}</strong> invalid / disposable addresses &middot; Generated at ${new Date().toISOString()}</div>
    <table>
      <thead>
        <tr><th>Line</th><th>Original Token</th><th>Reason Code</th><th>Reason Detail</th></tr>
      </thead>
      <tbody>
${rowsHtml}
      </tbody>
    </table>
  </div>
</body>
</html>`;
}

// ─── Machine-Readable Audit Report ──────────────────────────────────────────

export function buildAuditJson(result: SegmentationResult): string {
  const report = {
    engine: "MailFilter Studio Next",
    version: ENGINE_VERSION,
    generatedAtIso: new Date().toISOString(),
    telemetry: result.telemetry,
    optionsApplied: result.optionsApplied,
    bucketBreakdown: result.orderedBuckets.map((b) => ({
      priority: b.priority,
      id: b.id,
      label: b.label,
      count: b.count,
      shareOfValidPct: b.shareOfValidPct,
      topDomains: b.topDomains,
    })),
    topExactDomains: result.topDomains,
    rejectedSummaryCount: result.rejected.length,
  };
  return JSON.stringify(report, null, 2);
}

// ============================================================================
// Pure TypeScript CRC32 + True DEFLATE Compression PKZIP Archive Builder
// Zero external dependencies; uses native CompressionStream("deflate-raw")
// works identically across Node.js 22+ and all modern Web Browsers.
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipFileInput {
  name: string;
  data: Uint8Array | string;
}

interface PreparedZipEntry {
  filenameBytes: Uint8Array;
  compressedBytes: Uint8Array;
  uncompressedSize: number;
  compressedSize: number;
  crc32: number;
  compressionMethod: number; // 8 = Deflate, 0 = Stored
}

async function compressDeflateRaw(uncompressed: Uint8Array): Promise<Uint8Array> {
  if (uncompressed.length === 0) {
    return new Uint8Array(0);
  }

  if (typeof CompressionStream !== "undefined") {
    try {
      const cs = new CompressionStream("deflate-raw");
      const writer = cs.writable.getWriter();
      void writer.write(uncompressed as unknown as BufferSource);
      void writer.close();

      const reader = cs.readable.getReader();
      const chunks: Uint8Array[] = [];
      let totalLength = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          totalLength += value.length;
        }
      }

      const result = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
      }
      return result;
    } catch {
      // Fallback if deflate-raw fails
      return uncompressed;
    }
  }

  return uncompressed;
}

export async function createZipArchiveBytes(files: ZipFileInput[]): Promise<Uint8Array> {
  const textEncoder = new TextEncoder();
  const preparedEntries: PreparedZipEntry[] = [];

  for (const file of files) {
    const filenameBytes = textEncoder.encode(file.name);
    const rawData =
      typeof file.data === "string" ? textEncoder.encode(file.data) : file.data;

    const crc = computeCrc32(rawData);

    let compressedBytes = await compressDeflateRaw(rawData);
    let method = 8; // Deflate

    // If deflate produced larger size (tiny files), fall back to Stored (0)
    if (compressedBytes.length >= rawData.length) {
      compressedBytes = rawData;
      method = 0; // Stored
    }

    preparedEntries.push({
      filenameBytes,
      compressedBytes,
      uncompressedSize: rawData.length,
      compressedSize: compressedBytes.length,
      crc32: crc,
      compressionMethod: method,
    });
  }

  let localHeadersTotalSize = 0;
  for (const entry of preparedEntries) {
    localHeadersTotalSize += 30 + entry.filenameBytes.length + entry.compressedBytes.length;
  }

  let centralDirTotalSize = 0;
  for (const entry of preparedEntries) {
    centralDirTotalSize += 46 + entry.filenameBytes.length;
  }

  const totalArchiveSize = localHeadersTotalSize + centralDirTotalSize + 22;
  const outBuffer = new Uint8Array(totalArchiveSize);
  const view = new DataView(outBuffer.buffer);

  let currentOffset = 0;
  const localHeaderOffsets: number[] = [];

  // 1. Write Local File Headers & Data
  for (const entry of preparedEntries) {
    localHeaderOffsets.push(currentOffset);

    // Signature: 0x04034b50 (PK\x03\x04)
    view.setUint32(currentOffset, 0x04034b50, true);
    // Version needed: 20
    view.setUint16(currentOffset + 4, 20, true);
    // UTF-8 filename flag
    view.setUint16(currentOffset + 6, 0x0800, true);
    // Compression method
    view.setUint16(currentOffset + 8, entry.compressionMethod, true);
    // Last mod file time / date
    view.setUint16(currentOffset + 10, 0x6000, true);
    view.setUint16(currentOffset + 12, 0x5c21, true);
    // CRC-32
    view.setUint32(currentOffset + 14, entry.crc32, true);
    // Compressed size
    view.setUint32(currentOffset + 18, entry.compressedSize, true);
    // Uncompressed size
    view.setUint32(currentOffset + 22, entry.uncompressedSize, true);
    // Filename length
    view.setUint16(currentOffset + 26, entry.filenameBytes.length, true);
    // Extra field length
    view.setUint16(currentOffset + 28, 0, true);

    currentOffset += 30;

    // Filename
    outBuffer.set(entry.filenameBytes, currentOffset);
    currentOffset += entry.filenameBytes.length;

    // Data
    outBuffer.set(entry.compressedBytes, currentOffset);
    currentOffset += entry.compressedBytes.length;
  }

  const centralDirStartOffset = currentOffset;

  // 2. Write Central Directory Headers
  for (let i = 0; i < preparedEntries.length; i++) {
    const entry = preparedEntries[i];
    const localOffset = localHeaderOffsets[i];

    // Signature: 0x02014b50 (PK\x01\x02)
    view.setUint32(currentOffset, 0x02014b50, true);
    // Version made by: UNIX
    view.setUint16(currentOffset + 4, 0x0314, true);
    // Version needed: 20
    view.setUint16(currentOffset + 6, 20, true);
    // UTF-8 flag
    view.setUint16(currentOffset + 8, 0x0800, true);
    // Compression method
    view.setUint16(currentOffset + 10, entry.compressionMethod, true);
    // Last mod time / date
    view.setUint16(currentOffset + 12, 0x6000, true);
    view.setUint16(currentOffset + 14, 0x5c21, true);
    // CRC-32
    view.setUint32(currentOffset + 16, entry.crc32, true);
    // Compressed size
    view.setUint32(currentOffset + 20, entry.compressedSize, true);
    // Uncompressed size
    view.setUint32(currentOffset + 24, entry.uncompressedSize, true);
    // Filename length
    view.setUint16(currentOffset + 28, entry.filenameBytes.length, true);
    // Extra field length
    view.setUint16(currentOffset + 30, 0, true);
    // Comment length
    view.setUint16(currentOffset + 32, 0, true);
    // Disk number start
    view.setUint16(currentOffset + 34, 0, true);
    // Internal file attributes
    view.setUint16(currentOffset + 36, 0, true);
    // External file attributes
    view.setUint32(currentOffset + 38, 0x81a40000, true);
    // Relative offset of local header
    view.setUint32(currentOffset + 42, localOffset, true);

    currentOffset += 46;

    // Filename
    outBuffer.set(entry.filenameBytes, currentOffset);
    currentOffset += entry.filenameBytes.length;
  }

  const centralDirEndOffset = currentOffset;
  const centralDirSize = centralDirEndOffset - centralDirStartOffset;

  // 3. Write End of Central Directory Record (EOCD)
  // Signature: 0x06054b50 (PK\x05\x06)
  view.setUint32(currentOffset, 0x06054b50, true);
  // Number of this disk: 0
  view.setUint16(currentOffset + 4, 0, true);
  // Disk where central directory starts: 0
  view.setUint16(currentOffset + 6, 0, true);
  // Number of central directory records on this disk
  view.setUint16(currentOffset + 8, preparedEntries.length, true);
  // Total number of central directory records
  view.setUint16(currentOffset + 10, preparedEntries.length, true);
  // Size of central directory
  view.setUint32(currentOffset + 12, centralDirSize, true);
  // Offset of start of central directory
  view.setUint32(currentOffset + 16, centralDirStartOffset, true);
  // Comment length: 0
  view.setUint16(currentOffset + 20, 0, true);

  return outBuffer;
}

/**
 * Builds the complete multi-file segmented PKZIP delivery package with Deflate compression,
 * containing CSV, TSV, TXT, JSON, XML, HTML, and MANIFEST.
 */
export async function buildMasterZipBytes(result: SegmentationResult): Promise<Uint8Array> {
  const files: ZipFileInput[] = [];

  // 1. Individual bucket files (TXT, CSV, TSV)
  const bucketListMap: Record<BucketId, string> = {
    p0_custom: "00_p0_custom",
    gmail: "01_gmail",
    yahoo: "02_yahoo",
    outlook: "03_outlook",
    icloud: "04_icloud",
    aol: "05_aol",
    corporate: "06_corporate_b2b",
    institutional: "07_institutional",
    other: "08_secondary_webmail",
  };

  for (const [bucketId, baseName] of Object.entries(bucketListMap) as Array<[BucketId, string]>) {
    const bucket = result.buckets[bucketId];
    if (bucket && bucket.emails.length > 0) {
      files.push({
        name: `buckets/${baseName}.txt`,
        data: bucket.emails.join("\n"),
      });
      files.push({
        name: `buckets/${baseName}.csv`,
        data: buildBucketCsv(result, bucketId),
      });
      files.push({
        name: `buckets/${baseName}.tsv`,
        data: buildBucketTsv(result, bucketId),
      });
    }
  }

  // 2. Master formats of all valid segmented records
  files.push({
    name: "master_segmented_leads.csv",
    data: buildBucketCsv(result, "all"),
  });
  files.push({
    name: "master_segmented_leads.tsv",
    data: buildBucketTsv(result, "all"),
  });
  files.push({
    name: "master_clean_emails.txt",
    data: buildBucketTxt(result, "all"),
  });
  files.push({
    name: "master_clean_records.json",
    data: buildCleanJson(result),
  });
  files.push({
    name: "master_clean_leads.xml",
    data: buildBucketXml(result, "all"),
  });
  files.push({
    name: "master_clean_report.html",
    data: buildBucketHtml(result, "all"),
  });

  // 3. Rejected & malformed syntax audit formats
  if (result.rejected.length > 0) {
    files.push({
      name: "rejected_malformed_audit.csv",
      data: buildRejectedCsv(result),
    });
    files.push({
      name: "rejected_malformed_audit.tsv",
      data: buildRejectedTsv(result),
    });
    files.push({
      name: "rejected_malformed_audit.txt",
      data: buildRejectedTxt(result),
    });
    files.push({
      name: "rejected_malformed_audit.json",
      data: buildRejectedJson(result),
    });
    files.push({
      name: "rejected_malformed_audit.xml",
      data: buildRejectedXml(result),
    });
    files.push({
      name: "rejected_malformed_report.html",
      data: buildRejectedHtml(result),
    });
  }

  // 4. Machine-readable audit report JSON
  files.push({
    name: "segmentation_audit_report.json",
    data: buildAuditJson(result),
  });

  // 5. Plaintext MANIFEST.txt
  const manifest = [
    `MAILFILTER STUDIO NEXT v${ENGINE_VERSION} — DELIVERY BUNDLE MANIFEST`,
    `Generated At: ${new Date().toISOString()}`,
    `Source Stream: ${result.telemetry.sourceFileName} (${result.telemetry.sourceBytes.toLocaleString()} bytes)`,
    `Execution Mode: ${result.telemetry.executionMode}`,
    `Execution Duration: ${result.telemetry.durationMs.toFixed(2)} ms`,
    `Throughput: ${result.telemetry.throughputPerSec.toLocaleString()} tokens/sec`,
    "",
    "SEGMENTATION COUNTS:",
    `  Total Raw Tokens Scanned: ${result.telemetry.totalTokensScanned.toLocaleString()}`,
    `  Valid Unique Leads:       ${result.telemetry.validUniqueCount.toLocaleString()}`,
    `  Duplicates Filtered:      ${result.telemetry.duplicatesRemoved.toLocaleString()}`,
    `  Malformed Rejected:       ${result.telemetry.rejectedMalformedCount.toLocaleString()}`,
    `  Unique Domains:           ${result.telemetry.uniqueDomainsCount.toLocaleString()}`,
    "",
    "BUCKET BREAKDOWN:",
    ...result.orderedBuckets.map(
      (b) => `  [${b.priority}] ${b.label.padEnd(35)} : ${b.count.toLocaleString()} leads (${b.shareOfValidPct.toFixed(1)}%)`
    ),
    "",
    "ARCHIVE FORMATS INCLUDED:",
    "  /buckets/               -> Individual TXT, CSV, and TSV lists per provider bucket",
    "  /master_segmented_leads.csv -> Complete tagged lead records with comma delimiters",
    "  /master_segmented_leads.tsv -> Complete tagged lead records with tab delimiters",
    "  /master_clean_emails.txt    -> Clean newline-delimited addresses",
    "  /master_clean_records.json  -> Structured JSON dataset with metadata",
    "  /master_clean_leads.xml     -> Standard XML elements",
    "  /master_clean_report.html   -> Standalone styled responsive table report",
    "  /rejected_malformed_audit.* -> Full error logs in CSV, TSV, TXT, JSON, XML, HTML",
    "  /segmentation_audit_report.json -> Machine-readable telemetry report",
  ].join("\n");

  files.push({
    name: "MANIFEST.txt",
    data: manifest,
  });

  return await createZipArchiveBytes(files);
}
