import { NextResponse } from "next/server";
import dns from "node:dns/promises";
import type {
  MxVerificationItem,
  MxVerifyRequestPayload,
  MxVerifyResponsePayload,
} from "@/types/mailfilter";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

interface CacheEntry {
  item: MxVerificationItem;
  expiresAt: number;
}

const mxCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes TTL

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

    const now = Date.now();
    const results: MxVerificationItem[] = [];
    const domainsToResolve: string[] = [];

    for (const domain of uniqueDomains) {
      const cached = mxCache.get(domain);
      if (cached && cached.expiresAt > now) {
        results.push(cached.item);
      } else {
        domainsToResolve.push(domain);
      }
    }

    if (domainsToResolve.length > 0) {
      const promises = domainsToResolve.map(async (domain): Promise<MxVerificationItem> => {
        try {
          const records = await dns.resolveMx(domain);
          if (records && records.length > 0) {
            records.sort((a, b) => a.priority - b.priority);
            const item: MxVerificationItem = {
              domain,
              hasMx: true,
              primaryExchange: records[0].exchange,
            };
            mxCache.set(domain, { item, expiresAt: now + CACHE_TTL_MS });
            return item;
          }
          const noMxItem: MxVerificationItem = {
            domain,
            hasMx: false,
            primaryExchange: null,
          };
          mxCache.set(domain, { item: noMxItem, expiresAt: now + CACHE_TTL_MS });
          return noMxItem;
        } catch {
          const failedItem: MxVerificationItem = {
            domain,
            hasMx: false,
            primaryExchange: null,
          };
          mxCache.set(domain, { item: failedItem, expiresAt: now + CACHE_TTL_MS });
          return failedItem;
        }
      });

      const resolved = await Promise.all(promises);
      results.push(...resolved);
    }

    const payload: MxVerifyResponsePayload = { results };
    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to verify MX records for requested domains.",
      },
      { status: 500 }
    );
  }
}
