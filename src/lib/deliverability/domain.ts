/**
 * Domain-level mail acceptance check (server-only: uses node:dns).
 *
 * Decision table (RFC 5321 §5.1, RFC 7505):
 *   MX records present, not null           -> accepts_mail  (MX_FOUND)
 *   single MX "." / ""                     -> rejects_mail  (NULL_MX)
 *   NXDOMAIN                               -> rejects_mail  (DOMAIN_NOT_FOUND)
 *   no MX, but A/AAAA present              -> accepts_mail  (IMPLICIT_MX)
 *   no MX, no A/AAAA                       -> rejects_mail  (NO_MAIL_SERVER)
 *   timeout / SERVFAIL / refused / other   -> unknown       (DNS_TEMPORARY_FAILURE)
 *
 * Temporary failures are NEVER cached and never reported as "rejects_mail":
 * a slow resolver must not turn a live domain into an inactive one.
 */

import { Resolver } from "node:dns/promises";

export interface MxRecordLike {
  exchange: string;
  priority: number;
}

export interface DnsResolver {
  resolveMx(domain: string): Promise<MxRecordLike[]>;
  resolve4(domain: string): Promise<string[]>;
  resolve6(domain: string): Promise<string[]>;
}

export type DomainVerdict =
  | { kind: "accepts_mail"; reason: "MX_FOUND" | "IMPLICIT_MX"; mxHost: string; detail: string }
  | { kind: "rejects_mail"; reason: "DOMAIN_NOT_FOUND" | "NO_MAIL_SERVER" | "NULL_MX"; mxHost: null; detail: string }
  | { kind: "unknown"; reason: "DNS_TEMPORARY_FAILURE"; mxHost: null; detail: string };

/** DNS error codes that are an authoritative "no such data" answer. */
const NOT_FOUND_CODES = new Set(["ENOTFOUND"]);
const NO_DATA_CODES = new Set(["ENODATA"]);

function errorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err && typeof (err as { code: unknown }).code === "string") {
    return (err as { code: string }).code;
  }
  return "UNKNOWN";
}

function temporary(domain: string, step: string, err: unknown): DomainVerdict {
  return {
    kind: "unknown",
    reason: "DNS_TEMPORARY_FAILURE",
    mxHost: null,
    detail: `${step} lookup for ${domain} failed (${errorCode(err)})`,
  };
}

function normalizeExchange(exchange: string): string {
  return exchange.trim().replace(/\.$/, "").toLowerCase();
}

/** Resolve A/AAAA for the RFC 5321 implicit-MX fallback. */
async function addressFallback(domain: string, resolver: DnsResolver): Promise<DomainVerdict> {
  const outcomes = await Promise.allSettled([resolver.resolve4(domain), resolver.resolve6(domain)]);

  for (const o of outcomes) {
    if (o.status === "fulfilled" && o.value.length > 0) {
      return {
        kind: "accepts_mail",
        reason: "IMPLICIT_MX",
        mxHost: domain,
        detail: "No MX record; domain host itself accepts mail (RFC 5321 implicit MX)",
      };
    }
  }

  // Only conclude "no mail server" if every lookup gave an authoritative empty answer.
  for (const o of outcomes) {
    if (o.status === "rejected") {
      const code = errorCode(o.reason);
      if (!NO_DATA_CODES.has(code) && !NOT_FOUND_CODES.has(code)) {
        return temporary(domain, "A/AAAA", o.reason);
      }
    }
  }

  return {
    kind: "rejects_mail",
    reason: "NO_MAIL_SERVER",
    mxHost: null,
    detail: "Domain exists but publishes no MX, A, or AAAA record",
  };
}

export async function checkDomain(domain: string, resolver: DnsResolver): Promise<DomainVerdict> {
  let records: MxRecordLike[];
  try {
    records = await resolver.resolveMx(domain);
  } catch (err) {
    const code = errorCode(err);
    if (NOT_FOUND_CODES.has(code)) {
      return {
        kind: "rejects_mail",
        reason: "DOMAIN_NOT_FOUND",
        mxHost: null,
        detail: `Domain ${domain} does not exist (NXDOMAIN)`,
      };
    }
    if (NO_DATA_CODES.has(code)) {
      return addressFallback(domain, resolver);
    }
    return temporary(domain, "MX", err);
  }

  if (!records || records.length === 0) {
    return addressFallback(domain, resolver);
  }

  const usable = records
    .map((r) => ({ priority: r.priority, exchange: normalizeExchange(r.exchange) }))
    .filter((r) => r.exchange.length > 0)
    .sort((a, b) => a.priority - b.priority);

  if (usable.length === 0) {
    // RFC 7505: a single MX of "." means "this domain accepts no mail".
    return {
      kind: "rejects_mail",
      reason: "NULL_MX",
      mxHost: null,
      detail: "Domain publishes a null MX record and accepts no email",
    };
  }

  return {
    kind: "accepts_mail",
    reason: "MX_FOUND",
    mxHost: usable[0].exchange,
    detail: `Mail exchanger ${usable[0].exchange}`,
  };
}

// ─── Caching ────────────────────────────────────────────────────────────────

interface CacheEntry {
  verdict: DomainVerdict;
  expiresAt: number;
}

export interface DomainCacheOptions {
  acceptTtlMs?: number;
  rejectTtlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

/**
 * TTL cache for definitive verdicts only. `unknown` verdicts are never stored
 * so a transient DNS failure is retried on the next request.
 */
export class DomainVerdictCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly acceptTtlMs: number;
  private readonly rejectTtlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(opts: DomainCacheOptions = {}) {
    this.acceptTtlMs = opts.acceptTtlMs ?? 6 * 60 * 60 * 1000;
    this.rejectTtlMs = opts.rejectTtlMs ?? 60 * 60 * 1000;
    this.maxEntries = opts.maxEntries ?? 50_000;
    this.now = opts.now ?? Date.now;
  }

  get(domain: string): DomainVerdict | undefined {
    const e = this.entries.get(domain);
    if (!e) return undefined;
    if (e.expiresAt <= this.now()) {
      this.entries.delete(domain);
      return undefined;
    }
    return e.verdict;
  }

  set(domain: string, verdict: DomainVerdict): void {
    if (verdict.kind === "unknown") return;
    if (this.entries.size >= this.maxEntries) {
      // Map preserves insertion order: evict the oldest entry.
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    const ttl = verdict.kind === "accepts_mail" ? this.acceptTtlMs : this.rejectTtlMs;
    this.entries.set(domain, { verdict, expiresAt: this.now() + ttl });
  }

  get size(): number {
    return this.entries.size;
  }
}

export async function checkDomainCached(
  domain: string,
  resolver: DnsResolver,
  cache: DomainVerdictCache
): Promise<DomainVerdict> {
  const hit = cache.get(domain);
  if (hit) return hit;
  const verdict = await checkDomain(domain, resolver);
  cache.set(domain, verdict);
  return verdict;
}

// ─── Defaults ───────────────────────────────────────────────────────────────

/** Parse DNS_SERVERS ("1.1.1.1,8.8.8.8"); empty/invalid -> use the system resolver. */
export function parseDnsServers(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^[0-9a-fA-F:.[\]]+$/.test(s));
}

export function createSystemResolver(timeoutMs = 4000, tries = 2, servers: string[] = []): DnsResolver {
  const r = new Resolver({ timeout: timeoutMs, tries });
  // Some routers/ISP resolvers refuse or drop queries (EREFUSED); allow pinning public resolvers.
  if (servers.length > 0) r.setServers(servers);
  return {
    resolveMx: (d) => r.resolveMx(d),
    resolve4: (d) => r.resolve4(d),
    resolve6: (d) => r.resolve6(d),
  };
}

let sharedResolver: DnsResolver | null = null;
let sharedCache: DomainVerdictCache | null = null;

/** Process-wide resolver (per serverless instance). */
export function getSharedResolver(): DnsResolver {
  sharedResolver ??= createSystemResolver(4000, 2, parseDnsServers(process.env.DNS_SERVERS));
  return sharedResolver;
}

/** Process-wide verdict cache (per serverless instance). */
export function getSharedDomainCache(): DomainVerdictCache {
  sharedCache ??= new DomainVerdictCache();
  return sharedCache;
}
