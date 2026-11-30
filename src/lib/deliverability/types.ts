/**
 * Deliverability ("active vs inactive") contract.
 *
 * This file is framework-free and browser-safe: it holds only types and
 * constants, so client components and external integrations can import it
 * without pulling in `node:dns`.
 *
 * Semantics (deliberately three-valued — never guess):
 *   active   — the domain accepts mail AND the recipient's mail server
 *              confirmed this mailbox exists at check time.
 *   inactive — mail to this address will bounce: invalid syntax, disposable
 *              domain, domain does not exist, domain publishes no mail server
 *              or a null MX, or the mail server rejected the mailbox.
 *   unknown  — could not be confirmed either way: catch-all domain, temporary
 *              DNS/SMTP failure, mailbox full, provider blocks verification,
 *              or the mailbox-level check is not configured.
 *
 * "Active" means "the server accepts this recipient", not "a human reads it".
 */

export type DeliverabilityStatus = "active" | "inactive" | "unknown";

export const ACTIVE_REASONS = ["MAILBOX_CONFIRMED"] as const;

export const INACTIVE_REASONS = [
  "INVALID_SYNTAX",
  "DISPOSABLE_DOMAIN",
  "DOMAIN_NOT_FOUND",
  "NO_MAIL_SERVER",
  "NULL_MX",
  "MAILBOX_NOT_FOUND",
  "MAILBOX_DISABLED",
] as const;

export const UNKNOWN_REASONS = [
  "CATCH_ALL_DOMAIN",
  "MAILBOX_FULL",
  "DNS_TEMPORARY_FAILURE",
  "SMTP_UNREACHABLE",
  "MAILBOX_CHECK_FAILED",
  "MAILBOX_CHECK_DISABLED",
] as const;

export type ActiveReason = (typeof ACTIVE_REASONS)[number];
export type InactiveReason = (typeof INACTIVE_REASONS)[number];
export type UnknownReason = (typeof UNKNOWN_REASONS)[number];
export type DeliverabilityReason = ActiveReason | InactiveReason | UnknownReason;

export const ALL_REASONS: readonly DeliverabilityReason[] = [
  ...ACTIVE_REASONS,
  ...INACTIVE_REASONS,
  ...UNKNOWN_REASONS,
];

/** Human-readable explanation for each reason code (UI + exports). */
export const REASON_LABELS: Record<DeliverabilityReason, string> = {
  MAILBOX_CONFIRMED: "Mail server confirmed the mailbox exists",
  INVALID_SYNTAX: "Not a valid email address",
  DISPOSABLE_DOMAIN: "Disposable / burner email provider",
  DOMAIN_NOT_FOUND: "Domain does not exist",
  NO_MAIL_SERVER: "Domain has no mail server",
  NULL_MX: "Domain explicitly refuses all email (null MX)",
  MAILBOX_NOT_FOUND: "Mail server says this mailbox does not exist",
  MAILBOX_DISABLED: "Mailbox is disabled",
  CATCH_ALL_DOMAIN: "Domain accepts every address (catch-all), mailbox cannot be confirmed",
  MAILBOX_FULL: "Mailbox is full",
  DNS_TEMPORARY_FAILURE: "DNS lookup failed temporarily — retry later",
  SMTP_UNREACHABLE: "Could not connect to the mail server",
  MAILBOX_CHECK_FAILED: "Mailbox check failed or timed out — retry later",
  MAILBOX_CHECK_DISABLED: "Domain accepts mail; mailbox-level check is not configured",
};

export function statusForReason(reason: DeliverabilityReason): DeliverabilityStatus {
  if ((ACTIVE_REASONS as readonly string[]).includes(reason)) return "active";
  if ((INACTIVE_REASONS as readonly string[]).includes(reason)) return "inactive";
  return "unknown";
}

export interface DeliverabilityResult {
  /** Exactly what the caller sent (trimmed). */
  input: string;
  /** Canonical lowercase address, or null when the input is not a valid address. */
  email: string | null;
  domain: string | null;
  status: DeliverabilityStatus;
  reason: DeliverabilityReason;
  detail: string;
  /** Highest-priority MX host when known. */
  mxHost: string | null;
  isRoleAccount: boolean;
}

export type MailboxCheckMode = "reacher" | "disabled";

export interface DeliverabilitySummary {
  /** Unique, non-empty inputs received. */
  received: number;
  /** Inputs that resolved to a final result in this run. */
  checked: number;
  active: number;
  inactive: number;
  unknown: number;
  /** Inputs not processed because the time budget ran out — resubmit them. */
  pending: number;
  duplicatesRemoved: number;
  byReason: Partial<Record<DeliverabilityReason, number>>;
  mailboxCheck: MailboxCheckMode;
  durationMs: number;
}

export interface DeliverabilityRunOutput {
  results: DeliverabilityResult[];
  /** Inputs that were not checked (time budget exhausted). Never silently dropped. */
  pending: string[];
  summary: DeliverabilitySummary;
}

// ─── HTTP API contract (/api/deliverability) ────────────────────────────────

export interface DeliverabilityApiRequest {
  emails: string[];
  /** Set false to run only syntax + domain checks even when a mailbox verifier is configured. */
  checkMailbox?: boolean;
}

export type DeliverabilityApiResponse = DeliverabilityRunOutput;

export interface DeliverabilityCapabilities {
  mailboxCheck: MailboxCheckMode;
  maxEmailsPerRequest: number;
  requiresApiKey: boolean;
  statuses: DeliverabilityStatus[];
  reasons: Record<DeliverabilityReason, { status: DeliverabilityStatus; label: string }>;
}
