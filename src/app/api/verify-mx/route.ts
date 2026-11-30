import { NextResponse } from "next/server";
import {
  checkDomainCached,
  getSharedDomainCache,
  getSharedResolver,
} from "@/lib/deliverability/domain";
import type {
  MxVerificationItem,
  MxVerifyRequestPayload,
  MxVerifyResponsePayload,
} from "@/types/mailfilter";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Domain-level MX check. Shares its decision rules and cache with
 * /api/deliverability (see src/lib/deliverability/domain.ts):
 * temporary DNS failures report `status: "unknown"` and are not cached.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as MxVerifyRequestPayload;
    if (!body || !Array.isArray(body.domains)) {
      return NextResponse.json(
        { error: "Request body must contain a 'domains' string array." },
        { status: 400 }
      );
    }

    // Cap at 100 unique domains per batch
    const uniqueDomains = Array.from(
      new Set(
        body.domains
          .map((d) => (typeof d === "string" ? d.trim().toLowerCase() : ""))
          .filter(Boolean)
      )
    ).slice(0, 100);

    const resolver = getSharedResolver();
    const cache = getSharedDomainCache();

    const results = await Promise.all(
      uniqueDomains.map(async (domain): Promise<MxVerificationItem> => {
        const verdict = await checkDomainCached(domain, resolver, cache);
        return {
          domain,
          hasMx: verdict.kind === "accepts_mail",
          primaryExchange: verdict.mxHost,
          status: verdict.kind,
          reason: verdict.reason,
        };
      })
    );

    const payload: MxVerifyResponsePayload = { results };
    return NextResponse.json(payload, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Failed to verify MX records for requested domains." },
      { status: 500 }
    );
  }
}
