import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { mailboxConfigFromEnv } from "@/lib/deliverability/mailbox";
import {
  ALL_REASONS,
  REASON_LABELS,
  statusForReason,
  type DeliverabilityApiRequest,
  type DeliverabilityApiResponse,
  type DeliverabilityCapabilities,
  type DeliverabilityReason,
  type DeliverabilityStatus,
} from "@/lib/deliverability/types";
import { verifyEmails } from "@/lib/deliverability/verify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

/** Hard cap per request; callers send larger lists in batches and resubmit `pending`. */
const MAX_EMAILS_PER_REQUEST = 1000;
const MAX_BODY_BYTES = 1024 * 1024;
/** Leave headroom under maxDuration (30 s) for DNS stragglers and serialization. */
const TIME_BUDGET_MS = 20_000;

function jsonError(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** When DELIVERABILITY_API_KEY is set, require it as `Authorization: Bearer <key>` or `x-api-key`. */
function isAuthorized(request: Request): boolean {
  const expected = process.env.DELIVERABILITY_API_KEY?.trim();
  if (!expected) return true;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const provided = bearer || request.headers.get("x-api-key")?.trim() || "";
  if (!provided) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

export async function GET() {
  const { verifier } = mailboxConfigFromEnv();
  const reasons = Object.fromEntries(
    ALL_REASONS.map((r) => [r, { status: statusForReason(r), label: REASON_LABELS[r] }])
  ) as Record<DeliverabilityReason, { status: DeliverabilityStatus; label: string }>;

  const payload: DeliverabilityCapabilities = {
    mailboxCheck: verifier ? "reacher" : "disabled",
    maxEmailsPerRequest: MAX_EMAILS_PER_REQUEST,
    requiresApiKey: Boolean(process.env.DELIVERABILITY_API_KEY?.trim()),
    statuses: ["active", "inactive", "unknown"],
    reasons,
  };
  return NextResponse.json(payload);
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return jsonError(401, "Missing or invalid API key. Send it as 'Authorization: Bearer <key>' or 'x-api-key'.");
  }

  const declared = Number.parseInt(request.headers.get("content-length") ?? "", 10);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return jsonError(413, `Request body exceeds ${MAX_BODY_BYTES} bytes. Send at most ${MAX_EMAILS_PER_REQUEST} emails per request.`);
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return jsonError(400, "Could not read request body.");
  }
  if (text.length > MAX_BODY_BYTES) {
    return jsonError(413, `Request body exceeds ${MAX_BODY_BYTES} bytes. Send at most ${MAX_EMAILS_PER_REQUEST} emails per request.`);
  }

  let body: DeliverabilityApiRequest;
  try {
    body = JSON.parse(text) as DeliverabilityApiRequest;
  } catch {
    return jsonError(400, "Request body must be JSON: { \"emails\": string[], \"checkMailbox\"?: boolean }.");
  }

  if (!body || !Array.isArray(body.emails) || body.emails.some((e) => typeof e !== "string")) {
    return jsonError(400, "'emails' must be an array of strings.");
  }
  if (body.emails.length === 0) {
    return jsonError(400, "'emails' must contain at least one address.");
  }
  if (body.emails.length > MAX_EMAILS_PER_REQUEST) {
    return jsonError(
      413,
      `Too many emails (${body.emails.length}). Send at most ${MAX_EMAILS_PER_REQUEST} per request and resubmit 'pending' items.`
    );
  }
  if (body.checkMailbox !== undefined && typeof body.checkMailbox !== "boolean") {
    return jsonError(400, "'checkMailbox' must be a boolean when provided.");
  }

  try {
    const { verifier, concurrency } = mailboxConfigFromEnv();
    const output: DeliverabilityApiResponse = await verifyEmails(body.emails, {
      verifier: body.checkMailbox === false ? null : verifier,
      mailboxConcurrency: concurrency,
      deadlineAt: Date.now() + TIME_BUDGET_MS,
      signal: request.signal,
    });
    return NextResponse.json(output);
  } catch {
    // Do not echo inputs or internals: addresses are personal data.
    return jsonError(500, "Deliverability check failed unexpectedly. Retry the batch.");
  }
}
