# Next.js App Router API Reference

## `GET /api/health`
Returns operational status, engine version (`2.0.0-ts`), and active bucket count.

## `GET /api/rules`
Returns default `FilterOptions` and the full `P1`–`P8` `DOMAIN_RULES` metadata registry.

## `POST /api/filter`
Accepts either `application/json` (`{ rawText, fileName, options }`) or `multipart/form-data` (`file` or `rawText` + optional JSON `options`) and returns a complete `SegmentationResult` JSON payload.

## `POST /api/export`
Accepts `{ format: "txt" | "csv" | "rejected_csv" | "json" | "zip", bucketId, result }` and streams back the downloadable binary or text artifact with proper `Content-Disposition` headers.
