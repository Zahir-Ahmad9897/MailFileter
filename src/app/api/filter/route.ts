import { NextResponse } from "next/server";
import { runSegmentationEngine } from "@/lib/engine";
import type { FilterApiRequestPayload, FilterOptions } from "@/types/mailfilter";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const SERVERLESS_MAX_BYTES = 4.2 * 1024 * 1024; // 4.2 MB security payload guard

export async function POST(request: Request) {
  try {
    const contentLength = request.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > SERVERLESS_MAX_BYTES) {
      return NextResponse.json(
        {
          error:
            "Payload Too Large: Direct serverless endpoint is limited to 4.2 MB. Please process large files via the client Web Worker Turbo Engine.",
        },
        { status: 413 }
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    let rawText = "";
    let fileName = "api-payload.txt";
    let options: Partial<FilterOptions> | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const uploadedFile = formData.get("file");
      const textField = formData.get("rawText");
      const optionsField = formData.get("options");

      if (uploadedFile instanceof File) {
        fileName = uploadedFile.name || "uploaded-file.txt";
        rawText = await uploadedFile.text();
      } else if (typeof textField === "string") {
        rawText = textField;
      }

      if (typeof optionsField === "string" && optionsField.trim()) {
        options = JSON.parse(optionsField) as Partial<FilterOptions>;
      }
    } else {
      const body = (await request.json()) as FilterApiRequestPayload;
      rawText = body.rawText ?? "";
      fileName = body.fileName ?? "json-stream.txt";
      options = body.options;
    }

    const sourceBytes = new TextEncoder().encode(rawText).byteLength;
    if (sourceBytes > SERVERLESS_MAX_BYTES) {
      return NextResponse.json(
        {
          error:
            "Payload Too Large: Decoded raw content exceeds 4.2 MB serverless ceiling. Engage Turbo Worker in workbench.",
        },
        { status: 413 }
      );
    }

    if (!rawText || !rawText.trim()) {
      return NextResponse.json(
        { error: "Request must include non-empty 'rawText' or an uploaded text/CSV 'file'." },
        { status: 400 }
      );
    }

    const result = runSegmentationEngine({
      rawText,
      options,
      executionMode: "server-api",
      sourceFileName: fileName,
      sourceBytes,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to process email segmentation request.",
      },
      { status: 500 }
    );
  }
}
