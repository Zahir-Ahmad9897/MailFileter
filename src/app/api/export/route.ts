import { NextResponse } from "next/server";
import {
  buildAuditJson,
  buildBucketCsv,
  buildBucketTxt,
  buildMasterZipBytes,
  buildRejectedCsv,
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

    if (format === "txt") {
      const text = buildBucketTxt(result, bucketId);
      const filename = bucketId === "all" ? "all_valid_emails.txt" : `${bucketId}_emails.txt`;
      return new Response(text, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (format === "csv") {
      const csv = buildBucketCsv(result, bucketId);
      const filename =
        bucketId === "all" ? "master_segmented_leads.csv" : `${bucketId}_segmented.csv`;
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
          "Content-Disposition": 'attachment; filename="rejected_malformed_audit.csv"',
        },
      });
    }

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
