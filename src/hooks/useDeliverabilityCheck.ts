"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DeliverabilityApiResponse,
  DeliverabilityCapabilities,
  DeliverabilityResult,
} from "@/lib/deliverability/types";

export type DeliverabilityPhase = "idle" | "running" | "paused" | "done" | "error";

export interface DeliverabilityState {
  phase: DeliverabilityPhase;
  results: DeliverabilityResult[];
  /** Addresses not yet checked (kept on stop/error so the run can resume). */
  remaining: string[];
  total: number;
  error: string | null;
}

const INITIAL: DeliverabilityState = { phase: "idle", results: [], remaining: [], total: 0, error: null };

/** Batches stay small in mailbox mode so progress updates frequently and requests finish well inside the time budget. */
const MAILBOX_BATCH = 50;
const DOMAIN_BATCH = 500;
const MAX_STALLS = 3;

/** Case-insensitive de-duplication so the same address can't be counted twice across batches. */
function uniq(emails: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of emails) {
    const e = raw.trim();
    const key = e.toLowerCase();
    if (!e || seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

export function useDeliverabilityCheck(emails: readonly string[]) {
  const [capabilities, setCapabilities] = useState<DeliverabilityCapabilities | null>(null);
  const [capabilitiesError, setCapabilitiesError] = useState<string | null>(null);
  const [state, setState] = useState<DeliverabilityState>(INITIAL);
  const abortRef = useRef<AbortController | null>(null);
  const stateRef = useRef<DeliverabilityState>(INITIAL);

  const commit = useCallback((next: DeliverabilityState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/deliverability", { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        setCapabilities((await r.json()) as DeliverabilityCapabilities);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setCapabilitiesError("Could not reach the verification service. Check your connection and reload.");
      });
    return () => ctrl.abort();
  }, []);

  // A new cleaned list invalidates the previous verification run.
  useEffect(() => {
    abortRef.current?.abort();
    commit(INITIAL);
  }, [emails, commit]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const loop = useCallback(
    async (start: DeliverabilityState, apiKey: string) => {
      const ctrl = new AbortController();
      abortRef.current?.abort();
      abortRef.current = ctrl;

      let { results, remaining, total } = start;
      commit({ ...start, phase: "running", error: null });

      const batchSize = capabilities?.mailboxCheck === "reacher" ? MAILBOX_BATCH : DOMAIN_BATCH;
      const limit = Math.min(batchSize, capabilities?.maxEmailsPerRequest ?? batchSize);
      let stalls = 0;

      while (remaining.length > 0) {
        if (ctrl.signal.aborted) return;
        const batch = remaining.slice(0, limit);
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

        let data: DeliverabilityApiResponse;
        try {
          const res = await fetch("/api/deliverability", {
            method: "POST",
            headers,
            body: JSON.stringify({ emails: batch }),
            signal: ctrl.signal,
          });
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            const message =
              res.status === 401
                ? "This server requires an access key. Enter it above and resume."
                : body.error ?? `Verification request failed (HTTP ${res.status}).`;
            commit({ phase: "error", results, remaining, total, error: message });
            return;
          }
          data = (await res.json()) as DeliverabilityApiResponse;
        } catch {
          if (ctrl.signal.aborted) return;
          commit({
            phase: "error",
            results,
            remaining,
            total,
            error: "Network error while checking. Your progress is kept — resume when you're back online.",
          });
          return;
        }

        results = results.concat(data.results);
        // The server collapses variants of one address (e.g. "<a@x.com>" and "a@x.com"); keep progress honest.
        total = Math.max(results.length, total - data.summary.duplicatesRemoved);
        // Server returns unfinished work as `pending`: put it back at the front of the queue.
        remaining = [...data.pending, ...remaining.slice(batch.length)];

        if (data.results.length === 0) {
          stalls++;
          if (stalls >= MAX_STALLS) {
            commit({
              phase: "error",
              results,
              remaining,
              total,
              error: "The verification server is not making progress (it may be overloaded or blocked). Try resuming later.",
            });
            return;
          }
        } else {
          stalls = 0;
        }
        commit({ phase: "running", results, remaining, total, error: null });
      }

      commit({ phase: "done", results, remaining: [], total, error: null });
    },
    [capabilities, commit]
  );

  const start = useCallback(
    (apiKey = "") => {
      const list = uniq(emails);
      void loop({ phase: "running", results: [], remaining: list, total: list.length, error: null }, apiKey);
    },
    [emails, loop]
  );

  const resume = useCallback(
    (apiKey = "") => {
      const s = stateRef.current;
      if (s.remaining.length === 0) return;
      void loop(s, apiKey);
    },
    [loop]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    const s = stateRef.current;
    if (s.phase === "running") commit({ ...s, phase: "paused" });
  }, [commit]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    commit(INITIAL);
  }, [commit]);

  return { capabilities, capabilitiesError, state, start, resume, stop, reset };
}
