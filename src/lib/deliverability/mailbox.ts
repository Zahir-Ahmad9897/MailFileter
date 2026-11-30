/**
 * Mailbox-level verification (does this specific inbox exist?).
 *
 * This needs an SMTP conversation on outbound port 25, which Vercel/AWS/GCP/Azure
 * block. It is therefore delegated to a separate verifier service. The default
 * adapter targets a self-hosted Reacher backend (MIT, `reacherhq/backend`):
 *   POST {REACHER_URL}/v1/check_email   body: { to_email, from_email?, hello_name? }
 *   header x-reacher-secret: {REACHER_SECRET}   (when RCH__HEADER_SECRET is set on the server)
 *
 * Any other provider can be plugged in by implementing `MailboxVerifier`.
 */

export type MailboxVerdict =
  | { kind: "exists"; detail: string }
  | { kind: "not_exists"; reason: "MAILBOX_NOT_FOUND" | "MAILBOX_DISABLED"; detail: string }
  | {
      kind: "inconclusive";
      reason: "CATCH_ALL_DOMAIN" | "MAILBOX_FULL" | "SMTP_UNREACHABLE" | "MAILBOX_CHECK_FAILED";
      detail: string;
    };

export interface MailboxVerifier {
  readonly name: "reacher";
  /**
   * Must resolve (never reject) for verification outcomes. It MAY reject with an
   * AbortError when `signal` aborts, so the caller can re-queue the address.
   */
  verify(email: string, signal?: AbortSignal): Promise<MailboxVerdict>;
}

// ─── Reacher response mapping ───────────────────────────────────────────────

interface ReacherCoreError {
  type: string;
  message: string;
}

interface ReacherSmtp {
  can_connect_smtp: boolean;
  has_full_inbox: boolean;
  is_catch_all: boolean;
  is_deliverable: boolean;
  is_disabled: boolean;
}

export interface ReacherCheckOutput {
  input?: string;
  is_reachable: "safe" | "risky" | "invalid" | "unknown" | string;
  smtp: ReacherSmtp | ReacherCoreError;
  mx?: { accepts_mail: boolean; records: string[] } | ReacherCoreError;
  misc?: unknown;
  syntax?: unknown;
}

function isCoreError(v: unknown): v is ReacherCoreError {
  return Boolean(v && typeof v === "object" && "type" in v && "message" in v);
}

/**
 * Maps a Reacher result to a verdict. Order matters: specific SMTP signals win
 * over the coarse `is_reachable` label (e.g. Reacher labels role accounts
 * "risky" even when deliverable).
 */
export function mapReacherOutput(out: ReacherCheckOutput): MailboxVerdict {
  const smtp = out.smtp;

  if (!smtp || isCoreError(smtp)) {
    const msg = isCoreError(smtp) ? `${smtp.type}: ${smtp.message}` : "missing smtp section";
    return { kind: "inconclusive", reason: "MAILBOX_CHECK_FAILED", detail: `SMTP check error (${msg})` };
  }

  if (smtp.is_disabled) {
    return { kind: "not_exists", reason: "MAILBOX_DISABLED", detail: "Mail server reports the mailbox is disabled" };
  }
  if (smtp.is_catch_all) {
    return {
      kind: "inconclusive",
      reason: "CATCH_ALL_DOMAIN",
      detail: "Mail server accepts any recipient on this domain",
    };
  }
  if (smtp.has_full_inbox) {
    return { kind: "inconclusive", reason: "MAILBOX_FULL", detail: "Mail server reports the mailbox is full" };
  }
  if (smtp.is_deliverable) {
    return { kind: "exists", detail: "Mail server accepted the recipient" };
  }
  if (!smtp.can_connect_smtp) {
    return { kind: "inconclusive", reason: "SMTP_UNREACHABLE", detail: "Could not open an SMTP session with the mail server" };
  }
  if (out.is_reachable === "invalid") {
    return { kind: "not_exists", reason: "MAILBOX_NOT_FOUND", detail: "Mail server rejected the recipient" };
  }
  return {
    kind: "inconclusive",
    reason: "MAILBOX_CHECK_FAILED",
    detail: `Mail server gave no definitive answer (is_reachable=${String(out.is_reachable)})`,
  };
}

// ─── Reacher HTTP adapter ───────────────────────────────────────────────────

export interface ReacherConfig {
  baseUrl: string;
  secret?: string;
  endpoint?: string;
  fromEmail?: string;
  helloName?: string;
  /** Per-address timeout. SMTP servers can be slow; Reacher has no SMTP timeout by default. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function isAbortError(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && "name" in err && (err as { name: string }).name === "AbortError");
}

export function createReacherVerifier(config: ReacherConfig): MailboxVerifier {
  const base = config.baseUrl.replace(/\/+$/, "");
  const endpoint = config.endpoint ?? "/v1/check_email";
  const url = `${base}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
  const timeoutMs = config.timeoutMs ?? 45_000;
  const doFetch = config.fetchImpl ?? fetch;

  return {
    name: "reacher",
    async verify(email, signal) {
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (config.secret) headers["x-reacher-secret"] = config.secret;

      const body: Record<string, string> = { to_email: email };
      if (config.fromEmail) body.from_email = config.fromEmail;
      if (config.helloName) body.hello_name = config.helloName;

      let res: Response;
      try {
        res = await doFetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: combined });
      } catch (err) {
        // Caller-initiated abort (time budget): propagate so the address is re-queued.
        if (signal?.aborted) throw err;
        if (timeoutSignal.aborted || isAbortError(err) || (err as { name?: string })?.name === "TimeoutError") {
          return { kind: "inconclusive", reason: "MAILBOX_CHECK_FAILED", detail: `Verifier timed out after ${timeoutMs} ms` };
        }
        return { kind: "inconclusive", reason: "MAILBOX_CHECK_FAILED", detail: "Verifier service unreachable" };
      }

      if (!res.ok) {
        return {
          kind: "inconclusive",
          reason: "MAILBOX_CHECK_FAILED",
          detail: res.status === 401 || res.status === 403
            ? `Verifier rejected credentials (HTTP ${res.status}) — check REACHER_SECRET`
            : `Verifier responded HTTP ${res.status}`,
        };
      }

      let parsed: unknown;
      try {
        parsed = await res.json();
      } catch {
        return { kind: "inconclusive", reason: "MAILBOX_CHECK_FAILED", detail: "Verifier returned invalid JSON" };
      }
      if (!parsed || typeof parsed !== "object" || !("is_reachable" in parsed)) {
        return { kind: "inconclusive", reason: "MAILBOX_CHECK_FAILED", detail: "Verifier returned an unexpected payload" };
      }
      return mapReacherOutput(parsed as ReacherCheckOutput);
    },
  };
}

// ─── Environment wiring ─────────────────────────────────────────────────────

export interface MailboxEnvConfig {
  verifier: MailboxVerifier | null;
  concurrency: number;
}

function intFromEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function mailboxConfigFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): MailboxEnvConfig {
  const baseUrl = env.REACHER_URL?.trim();
  const concurrency = intFromEnv(env.REACHER_CONCURRENCY, 5, 1, 50);
  if (!baseUrl) return { verifier: null, concurrency };

  return {
    verifier: createReacherVerifier({
      baseUrl,
      secret: env.REACHER_SECRET?.trim() || undefined,
      endpoint: env.REACHER_ENDPOINT?.trim() || undefined,
      fromEmail: env.REACHER_FROM_EMAIL?.trim() || undefined,
      helloName: env.REACHER_HELLO_NAME?.trim() || undefined,
      timeoutMs: intFromEnv(env.REACHER_TIMEOUT_MS, 45_000, 1_000, 300_000),
    }),
    concurrency,
  };
}
