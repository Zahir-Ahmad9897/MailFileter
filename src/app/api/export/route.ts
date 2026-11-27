import { NextResponse } from "next/server";
import {
  buildAuditJson,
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
import type { ExportApiRequestPayload } from "@/types/mailfilter";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ExportApiRequestPayload;
    const { format, bucketId = "all", result } = body;

    if (!result || !result.buckets) {
      return NextResponse.json(
        { error: "Missing valid SegmentationResult payload for export." },
        { status: 400 }
      );
    }

    // 1. ZIP bundle
    if (format === "zip") {
      const zipBytes = await buildMasterZipBytes(result);
      return new Response(zipBytes as unknown as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="mailfilter_segmented_bundle.zip"',
          "Content-Length": String(zipBytes.byteLength),
        },
      });
    }

    // 2. TXT formats
    if (format === "txt") {
      const text = buildBucketTxt(result, bucketId);
      const filename = bucketId === "all" ? "clean_emails.txt" : `${bucketId}_emails.txt`;
      return new Response(text, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    // 3. CSV formats
    if (format === "csv") {
      const csv = buildBucketCsv(result, bucketId);
      const filename =
        bucketId === "all" ? "clean_leads.csv" : `${bucketId}_leads.csv`;
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (format === "rejected_csv") {
      const csv = buildRejectedCsv(result);
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="rejected_leads.csv"',
        },
      });
    }

    // 4. TSV formats
    if (format === "tsv") {
      const tsv = buildBucketTsv(result, bucketId);
      const filename =
        bucketId === "all" ? "clean_leads.tsv" : `${bucketId}_leads.tsv`;
      return new Response(tsv, {
        status: 200,
        headers: {
          "Content-Type": "text/tab-separated-values; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (format === "rejected_tsv") {
      const tsv = buildRejectedTsv(result);
      return new Response(tsv, {
        status: 200,
        headers: {
          "Content-Type": "text/tab-separated-values; charset=utf-8",
          "Content-Disposition": 'attachment; filename="rejected_leads.tsv"',
        },
      });
    }

    // 5. XML formats
    if (format === "xml") {
      const xml = buildBucketXml(result, bucketId);
      const filename =
        bucketId === "all" ? "clean_leads.xml" : `${bucketId}_leads.xml`;
      return new Response(xml, {
        status: 200,
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (format === "rejected_xml") {
      const xml = buildRejectedXml(result);
      return new Response(xml, {
        status: 200,
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Content-Disposition": 'attachment; filename="rejected_leads.xml"',
        },
      });
    }

    // 6. HTML formats
    if (format === "html") {
      const html = buildBucketHtml(result, bucketId);
      const filename =
        bucketId === "all" ? "clean_leads.html" : `${bucketId}_leads.html`;
      return new Response(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (format === "rejected_html") {
      const html = buildRejectedHtml(result);
      return new Response(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": 'attachment; filename="rejected_leads.html"',
        },
      });
    }

    // 7. JSON format (Clean records or full audit report)
    if (format === "json") {
      const json = buildCleanJson(result);
      return new Response(json, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": 'attachment; filename="clean_leads.json"',
        },
      });
    }

    // Default: full audit JSON
    const json = buildAuditJson(result);
    return new Response(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="segmentation_audit_report.json"',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to generate export artifact.",
      },
      { status: 500 }
    );
  }
}
