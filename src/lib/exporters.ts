import type { BucketId, SegmentationResult } from "@/types/mailfilter";
import { ENGINE_VERSION } from "./rules";

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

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
  }));
  return JSON.stringify(data, null, 2);
}

export function buildRejectedTxt(result: SegmentationResult): string {
  return result.rejected.map((r) => r.rawToken || r.normalizedCandidate).join("\n");
}

export function buildRejectedJson(result: SegmentationResult): string {
  return JSON.stringify(result.rejected, null, 2);
}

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

      const chunks: Uint8Array[] = [];
      const reader = cs.readable.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) chunks.push(value);
      }

      const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
      const result = new Uint8Array(totalLen);
      let offset = 0;
      for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
      }
      return result;
    } catch {
      // Fallback to uncompressed if stream errors
      return uncompressed;
    }
  }

  return uncompressed;
}

/**
 * Builds a zip archive binary in pure TypeScript using true Deflate compression (method = 8)
 * via native CompressionStream("deflate-raw"). Zero dependencies.
 */
export async function createZipArchiveBytes(files: ZipFileInput[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const preparedEntries: PreparedZipEntry[] = [];

  for (const f of files) {
    const rawData =
      typeof f.data === "string" ? encoder.encode(f.data) : f.data;
    const filenameBytes = encoder.encode(f.name.replace(/\\/g, "/"));
    const crc = computeCrc32(rawData);

    let compressedBytes = await compressDeflateRaw(rawData);
    let method = 8; // Deflate

    // If deflate produced equal or larger, or compression stream was unavailable
    if (compressedBytes.length >= rawData.length || compressedBytes === rawData) {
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

  // Calculate local file headers size
  let localHeadersTotalSize = 0;
  for (const entry of preparedEntries) {
    // 30 bytes fixed + filename length + compressed size
    localHeadersTotalSize += 30 + entry.filenameBytes.length + entry.compressedBytes.length;
  }

  // Calculate central directory size
  let centralDirTotalSize = 0;
  for (const entry of preparedEntries) {
    // 46 bytes fixed + filename length
    centralDirTotalSize += 46 + entry.filenameBytes.length;
  }

  // End of central directory record = 22 bytes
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
    // Version needed: 20 (2.0 for Deflate)
    view.setUint16(currentOffset + 4, 20, true);
    // General purpose bit flag: 0 (or bit 11 for UTF-8)
    view.setUint16(currentOffset + 6, 0x0800, true); // UTF-8 filename flag
    // Compression method: 8 (Deflate) or 0 (Stored)
    view.setUint16(currentOffset + 8, entry.compressionMethod, true);
    // Last mod file time / date: static default (12:00:00, 2026-01-01)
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
    // Extra field length: 0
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
    // Version made by: UNIX / standard
    view.setUint16(currentOffset + 4, 0x0314, true);
    // Version needed: 20
    view.setUint16(currentOffset + 6, 20, true);
    // Bit flag: UTF-8
    view.setUint16(currentOffset + 8, 0x0800, true);
    // Compression method
    view.setUint16(currentOffset + 10, entry.compressionMethod, true);
    // Time / Date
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
    // File comment length
    view.setUint16(currentOffset + 32, 0, true);
    // Disk number start
    view.setUint16(currentOffset + 34, 0, true);
    // Internal file attributes
    view.setUint16(currentOffset + 36, 0, true);
    // External file attributes
    view.setUint32(currentOffset + 38, 0x81a40000, true); // -rw-r--r--
    // Relative offset of local header
    view.setUint32(currentOffset + 42, localOffset, true);

    currentOffset += 46;

    // Filename
    outBuffer.set(entry.filenameBytes, currentOffset);
    currentOffset += entry.filenameBytes.length;
  }

  const centralDirSize = currentOffset - centralDirStartOffset;

  // 3. Write End of Central Directory Record (EOCD)
  // Signature: 0x06054b50 (PK\x05\x06)
  view.setUint32(currentOffset, 0x06054b50, true);
  // Number of this disk: 0
  view.setUint16(currentOffset + 4, 0, true);
  // Disk with central directory: 0
  view.setUint16(currentOffset + 6, 0, true);
  // Total entries on this disk
  view.setUint16(currentOffset + 8, preparedEntries.length, true);
  // Total entries overall
  view.setUint16(currentOffset + 10, preparedEntries.length, true);
  // Size of central directory
  view.setUint32(currentOffset + 12, centralDirSize, true);
  // Offset of central directory
  view.setUint32(currentOffset + 16, centralDirStartOffset, true);
  // Zip file comment length: 0
  view.setUint16(currentOffset + 20, 0, true);

  return outBuffer;
}

/**
 * Builds the complete multi-file segmented PKZIP delivery package with Deflate compression.
 */
export async function buildMasterZipBytes(result: SegmentationResult): Promise<Uint8Array> {
  const files: ZipFileInput[] = [];

  // 1. Individual TXT lists for each non-empty bucket
  const bucketListMap: Record<BucketId, string> = {
    p0_custom: "00_p0_custom.txt",
    gmail: "01_gmail.txt",
    yahoo: "02_yahoo.txt",
    outlook: "03_outlook.txt",
    icloud: "04_icloud.txt",
    aol: "05_aol.txt",
    corporate: "06_corporate_b2b.txt",
    institutional: "07_institutional.txt",
    other: "08_secondary_webmail.txt",
  };

  for (const [bucketId, filename] of Object.entries(bucketListMap) as Array<[BucketId, string]>) {
    const bucket = result.buckets[bucketId];
    if (bucket && bucket.emails.length > 0) {
      files.push({
        name: `buckets/${filename}`,
        data: bucket.emails.join("\n"),
      });
    }
  }

  // 2. Master CSV of all valid segmented records
  files.push({
    name: "master_segmented_leads.csv",
    data: buildBucketCsv(result, "all"),
  });

  // 3. Rejected & malformed syntax audit CSV (if any rejected records exist)
  if (result.rejected.length > 0) {
    files.push({
      name: "rejected_malformed_audit.csv",
      data: buildRejectedCsv(result),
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
    "ARCHIVE STRUCTURE:",
    "  /buckets/               -> Individual newline-delimited email lists per provider bucket",
    "  /master_segmented_leads.csv -> Complete tagged lead records with domain & priority fields",
    "  /rejected_malformed_audit.csv -> Syntax error log with line numbers & rejection codes",
    "  /segmentation_audit_report.json -> Full machine-readable telemetry report",
  ].join("\n");

  files.push({
    name: "MANIFEST.txt",
    data: manifest,
  });

  return await createZipArchiveBytes(files);
}
