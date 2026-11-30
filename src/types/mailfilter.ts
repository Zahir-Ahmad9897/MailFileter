export type BucketId =
  | "p0_custom"
  | "gmail"
  | "yahoo"
  | "outlook"
  | "icloud"
  | "aol"
  | "corporate"
  | "institutional"
  | "other";

export type PriorityCode = "P0" | "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7" | "P8";

export type ExecutionMode = "server-api" | "client-turbo-worker" | "client-sync-fallback";

export type RejectionReasonCode =
  | "EMPTY_TOKEN"
  | "MISSING_AT_SYMBOL"
  | "MULTIPLE_AT_SYMBOLS"
  | "INVALID_LOCAL_PART"
  | "LOCAL_PART_TOO_LONG"
  | "EMAIL_TOO_LONG"
  | "MISSING_DOMAIN_DOT"
  | "INVALID_DOMAIN_SYNTAX"
  | "INVALID_TLD"
  | "CONSECUTIVE_DOTS"
  | "DISPOSABLE_DOMAIN";

export interface CustomP0Rule {
  id: string;
  label: string;
  pattern: string; // e.g. "stripe.com, linear.app" or "*.pk, *.ae"
  accentHex: string;
}

export interface DomainRuleDefinition {
  id: BucketId;
  priority: PriorityCode;
  rank: number;
  label: string;
  shortLabel: string;
  tagline: string;
  accentHex: string;
  badgeBgHex: string;
  exactDomains: readonly string[];
  patternHints: readonly string[];
  matchDescription: string;
}

export interface FilterOptions {
  /** Deduplicate case-insensitively while preserving first-seen casing or normalized lowercase */
  deduplicate: boolean;
  /** Strip surrounding quotes, angle brackets <user@domain.com>, mailto:, and trailing delimiters */
  stripWrappers: boolean;
  /** Normalize valid addresses to lowercase canonical form */
  lowercaseOutput: boolean;
  /** Strip Gmail/Googlemail +tag sub-addressing (e.g., name+promo@gmail.com -> name@gmail.com) */
  stripPlusAliases: boolean;
  /** Route secondary consumer webmail (Proton, Zoho, GMX, Yandex, Fastmail) to P8 instead of Corporate P6 */
  isolateSecondaryWebmail: boolean;
  /** Reject burner and disposable email domains with DISPOSABLE_DOMAIN */
  excludeDisposableDomains: boolean;
  /** Tag role-based mailboxes (admin@, sales@, support@, info@, etc.) */
  flagRoleAccounts: boolean;
  /** Maximum preview rows returned per bucket to keep payloads lightweight */
  previewLimit: number;
  /** Custom P0 priority rules evaluated before P1 Gmail */
  customP0Rules?: CustomP0Rule[];
}

export interface ValidEmailRecord {
  email: string;
  localPart: string;
  domain: string;
  bucketId: BucketId;
  priority: PriorityCode;
  matchedRule: string;
  sourceLine: number;
  isRoleAccount: boolean;
  mxStatus?: "verified" | "unverified" | "failed";
}

export interface RejectedRecord {
  lineNumber: number;
  rawToken: string;
  normalizedCandidate: string;
  reasonCode: RejectionReasonCode;
  reasonDetail: string;
}

export interface BucketSummary {
  id: BucketId;
  priority: PriorityCode;
  rank: number;
  label: string;
  shortLabel: string;
  accentHex: string;
  badgeBgHex: string;
  count: number;
  shareOfValidPct: number;
  emails: string[];
  samplePreview: string[];
  topDomains: Array<{ domain: string; count: number }>;
}

export interface DomainFrequency {
  domain: string;
  count: number;
  bucketId: BucketId;
  priority: PriorityCode;
  shareOfValidPct: number;
}

export interface TelemetryStats {
  totalTokensScanned: number;
  validUniqueCount: number;
  duplicatesRemoved: number;
  rejectedMalformedCount: number;
  uniqueDomainsCount: number;
  corporateSharePct: number;
  consumerWebmailSharePct: number;
  institutionalSharePct: number;
  durationMs: number;
  throughputPerSec: number;
  executionMode: ExecutionMode;
  sourceFileName: string;
  sourceBytes: number;
}

export interface SegmentationResult {
  telemetry: TelemetryStats;
  optionsApplied: FilterOptions;
  buckets: Record<BucketId, BucketSummary>;
  orderedBuckets: BucketSummary[];
  records: ValidEmailRecord[];
  rejected: RejectedRecord[];
  topDomains: DomainFrequency[];
}

export interface FilterApiRequestPayload {
  rawText: string;
  fileName?: string;
  options?: Partial<FilterOptions>;
}

export interface ExportApiRequestPayload {
  format:
    | "txt"
    | "csv"
    | "tsv"
    | "rejected_csv"
    | "rejected_tsv"
    | "json"
    | "xml"
    | "rejected_xml"
    | "html"
    | "rejected_html"
    | "zip";
  bucketId?: BucketId | "all";
  result: SegmentationResult;
}

export interface MxVerificationItem {
  domain: string;
  hasMx: boolean;
  primaryExchange: string | null;
  /** "unknown" = temporary DNS failure; retry rather than treating the domain as dead. */
  status?: "accepts_mail" | "rejects_mail" | "unknown";
  reason?: string;
}

export interface MxVerifyRequestPayload {
  domains: string[];
}

export interface MxVerifyResponsePayload {
  results: MxVerificationItem[];
}
