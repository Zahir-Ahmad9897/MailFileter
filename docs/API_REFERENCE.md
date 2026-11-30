# Next.js App Router API Reference

## `GET /api/health`
Returns operational status, engine version (`2.0.0-ts`), and active bucket count.

## `GET /api/rules`
Returns default `FilterOptions` and the full `P1`–`P8` `DOMAIN_RULES` metadata registry.

## `POST /api/filter`
Accepts either `application/json` (`{ rawText, fileName, options }`) or `multipart/form-data` (`file` or `rawText` + optional JSON `options`) and returns a complete `SegmentationResult` JSON payload.

## `POST /api/export`
Accepts `{ format: "txt" | "csv" | "rejected_csv" | "json" | "zip", bucketId, result }` and streams back the downloadable binary or text artifact with proper `Content-Disposition` headers.

## `POST /api/verify-mx`
Accepts `{ domains: string[] }` (max 100 unique) and returns `{ results: [{ domain, hasMx, primaryExchange, status, reason }] }`. `status` is `accepts_mail`, `rejects_mail`, or `unknown` (temporary DNS failure, not cached — retry).

## `GET /api/deliverability`
Returns verification capabilities: `mailboxCheck` (`reacher` | `disabled`), `maxEmailsPerRequest`, `requiresApiKey`, and the reason → status table.

## `POST /api/deliverability`
Accepts `{ emails: string[], checkMailbox?: boolean }` (max 1000 per request) and returns `{ results, pending, summary }`, classifying each address as `active`, `inactive`, or `unknown` with a reason code. Resubmit `pending`. Requires `Authorization: Bearer <key>` or `x-api-key` when `DELIVERABILITY_API_KEY` is set. Full contract: [DELIVERABILITY.md](./DELIVERABILITY.md).
