/**
 * Active / inactive email verification pipeline (server-only).
 *
 *   1. syntax + disposable check (reuses the existing validator)  -> inactive on failure
 *   2. canonical de-duplication
 *   3. one DNS check per unique domain (cached)                    -> inactive / unknown
 *   4. mailbox check per address via MailboxVerifier (optional)    -> active / inactive / unknown
 *
 * Guarantees (tested):
 *   - every unique non-empty input appears exactly once, either in `results` or in `pending`
 *   - `active` is only ever produced by a verifier "exists" verdict
 *   - a transient failure is `unknown`, never `inactive`
 *   - work that misses the time budget is returned as `pending`, never dropped or guessed
 */

import { DEFAULT_FILTER_OPTIONS } from "../rules";
import { parseAndValidateToken } from "../validator";
import type { FilterOptions } from "../../types/mailfilter";
import {
  checkDomainCached,
  getSharedDomainCache,
  getSharedResolver,
  type DnsResolver,
  type DomainVerdict,
  type DomainVerdictCache,
} from "./domain";
import type { MailboxVerdict, MailboxVerifier } from "./mailbox";
import {
  statusForReason,
  type DeliverabilityReason,
  type DeliverabilityResult,
  type DeliverabilityRunOutput,
  type DeliverabilitySummary,
} from "./types";

const VALIDATION_OPTIONS: FilterOptions = {
  ...DEFAULT_FILTER_OPTIONS,
  stripWrappers: true,
  lowercaseOutput: true,
  stripPlusAliases: false,
  excludeDisposableDomains: true,
  flagRoleAccounts: true,
};

export interface VerifyProgress {
  done: number;
  total: number;
}

export interface VerifyOptions {
  resolver?: DnsResolver;
  cache?: DomainVerdictCache;
  /** null/undefined = domain-level only; valid deliverable domains become `unknown` (MAILBOX_CHECK_DISABLED). */
  verifier?: MailboxVerifier | null;
  domainConcurrency?: number;
  mailboxConcurrency?: number;
  /** Epoch ms after which no new checks start and in-flight mailbox checks are aborted into `pending`. */
  deadlineAt?: number;
  signal?: AbortSignal;
  now?: () => number;
  onResult?: (result: DeliverabilityResult) => void;
  onProgress?: (progress: VerifyProgress) => void;
}

interface Entry {
  input: string;
  email: string | null;
  domain: string | null;
  isRoleAccount: boolean;
}

async function runPool<T>(items: readonly T[], concurrency: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (next < items.length) {
        const i = next++;
        await worker(items[i]);
      }
    })
  );
}

function domainReason(v: DomainVerdict): DeliverabilityReason | null {
  if (v.kind === "rejects_mail") return v.reason;
  if (v.kind === "unknown") return v.reason;
  return null;
}

function mailboxReason(v: MailboxVerdict): DeliverabilityReason {
  return v.kind === "exists" ? "MAILBOX_CONFIRMED" : v.reason;
}

export async function verifyEmails(inputs: readonly string[], opts: VerifyOptions = {}): Promise<DeliverabilityRunOutput> {
  const now = opts.now ?? Date.now;
  const startedAt = now();
  const resolver = opts.resolver ?? getSharedResolver();
  const cache = opts.cache ?? getSharedDomainCache();
  const verifier = opts.verifier ?? null;

  // Time budget: one controller that fires on the deadline or on the caller's signal.
  const budget = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (opts.deadlineAt !== undefined) {
    const ms = Math.max(0, opts.deadlineAt - now());
    timer = setTimeout(() => budget.abort(), ms);
  }
  const onCallerAbort = () => budget.abort();
  if (opts.signal) {
    if (opts.signal.aborted) budget.abort();
    else opts.signal.addEventListener("abort", onCallerAbort, { once: true });
  }

  try {
    // ── Stage 1 + 2: validate and de-duplicate ─────────────────────────────
    const entries: Entry[] = [];
    const seen = new Set<string>();
    let duplicatesRemoved = 0;
    const results = new Map<number, DeliverabilityResult>();
    const pending = new Set<number>();

    const finalize = (idx: number, reason: DeliverabilityReason, detail: string, mxHost: string | null = null) => {
      const e = entries[idx];
      const result: DeliverabilityResult = {
        input: e.input,
        email: e.email,
        domain: e.domain,
        status: statusForReason(reason),
        reason,
        detail,
        mxHost,
        isRoleAccount: e.isRoleAccount,
      };
      results.set(idx, result);
      opts.onResult?.(result);
      opts.onProgress?.({ done: results.size, total: entries.length });
    };

    const byDomain = new Map<string, number[]>();

    for (const raw of inputs) {
      if (typeof raw !== "string") continue;
      const input = raw.trim();
      if (!input) continue;

      const parsed = parseAndValidateToken(input, VALIDATION_OPTIONS);
      const key = parsed.ok ? parsed.canonicalEmail : `invalid:${input.toLowerCase()}`;
      if (seen.has(key)) {
        duplicatesRemoved++;
        continue;
      }
      seen.add(key);

      const idx = entries.length;
      if (!parsed.ok) {
        const domainGuess = input.includes("@") ? input.slice(input.lastIndexOf("@") + 1).toLowerCase() || null : null;
        entries.push({ input, email: null, domain: domainGuess, isRoleAccount: false });
        if (parsed.reasonCode === "DISPOSABLE_DOMAIN") {
          entries[idx].email = parsed.normalizedCandidate.toLowerCase();
          finalize(idx, "DISPOSABLE_DOMAIN", parsed.reasonDetail);
        } else {
          finalize(idx, "INVALID_SYNTAX", `${parsed.reasonCode}: ${parsed.reasonDetail}`);
        }
        continue;
      }

      entries.push({
        input,
        email: parsed.canonicalEmail,
        domain: parsed.domain,
        isRoleAccount: parsed.isRoleAccount,
      });
      const list = byDomain.get(parsed.domain);
      if (list) list.push(idx);
      else byDomain.set(parsed.domain, [idx]);
    }

    // ── Stage 3: one DNS check per unique domain ───────────────────────────
    const mailboxQueue: Array<{ idx: number; mxHost: string }> = [];

    await runPool([...byDomain.entries()], opts.domainConcurrency ?? 16, async ([domain, idxs]) => {
      if (budget.signal.aborted) {
        for (const i of idxs) pending.add(i);
        return;
      }
      let verdict: DomainVerdict;
      try {
        verdict = await checkDomainCached(domain, resolver, cache);
      } catch (err) {
        verdict = {
          kind: "unknown",
          reason: "DNS_TEMPORARY_FAILURE",
          mxHost: null,
          detail: `DNS check for ${domain} threw (${err instanceof Error ? err.name : "error"})`,
        };
      }

      const reason = domainReason(verdict);
      if (reason) {
        for (const i of idxs) finalize(i, reason, verdict.detail);
        return;
      }
      for (const i of idxs) {
        if (!verifier) finalize(i, "MAILBOX_CHECK_DISABLED", verdict.detail, verdict.mxHost);
        else mailboxQueue.push({ idx: i, mxHost: verdict.mxHost ?? domain });
      }
    });

    // ── Stage 4: mailbox checks ────────────────────────────────────────────
    if (verifier && mailboxQueue.length > 0) {
      const catchAllDomains = new Set<string>();

      await runPool(mailboxQueue, opts.mailboxConcurrency ?? 5, async ({ idx, mxHost }) => {
        const e = entries[idx];
        if (budget.signal.aborted) {
          pending.add(idx);
          return;
        }
        // Once a domain is known to accept everything, further probes add cost but no information.
        if (e.domain && catchAllDomains.has(e.domain)) {
          finalize(idx, "CATCH_ALL_DOMAIN", "Domain previously detected as catch-all in this run", mxHost);
          return;
        }

        let verdict: MailboxVerdict;
        try {
          verdict = await verifier.verify(e.email as string, budget.signal);
        } catch {
          if (budget.signal.aborted) {
            pending.add(idx);
            return;
          }
          verdict = { kind: "inconclusive", reason: "MAILBOX_CHECK_FAILED", detail: "Verifier call failed" };
        }

        if (verdict.kind === "inconclusive" && verdict.reason === "CATCH_ALL_DOMAIN" && e.domain) {
          catchAllDomains.add(e.domain);
        }
        finalize(idx, mailboxReason(verdict), verdict.detail, mxHost);
      });
    }

    // ── Assemble in input order ────────────────────────────────────────────
    const ordered: DeliverabilityResult[] = [];
    const pendingInputs: string[] = [];
    const byReason: Partial<Record<DeliverabilityReason, number>> = {};
    let active = 0;
    let inactive = 0;
    let unknown = 0;

    for (let i = 0; i < entries.length; i++) {
      const r = results.get(i);
      if (!r) {
        // Defensive: anything without a result is pending, never lost.
        pendingInputs.push(entries[i].input);
        continue;
      }
      ordered.push(r);
      byReason[r.reason] = (byReason[r.reason] ?? 0) + 1;
      if (r.status === "active") active++;
      else if (r.status === "inactive") inactive++;
      else unknown++;
    }

    const summary: DeliverabilitySummary = {
      received: entries.length,
      checked: ordered.length,
      active,
      inactive,
      unknown,
      pending: pendingInputs.length,
      duplicatesRemoved,
      byReason,
      mailboxCheck: verifier ? "reacher" : "disabled",
      durationMs: Math.max(0, now() - startedAt),
    };

    return { results: ordered, pending: pendingInputs, summary };
  } finally {
    if (timer) clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onCallerAbort);
  }
}
