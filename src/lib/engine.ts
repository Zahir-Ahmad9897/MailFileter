import type {
  BucketId,
  BucketSummary,
  DomainFrequency,
  ExecutionMode,
  FilterOptions,
  RejectedRecord,
  SegmentationResult,
  ValidEmailRecord,
} from "@/types/mailfilter";
import {
  classifyDomain,
  DEFAULT_FILTER_OPTIONS,
  DOMAIN_RULES,
  P0_CUSTOM_RULE_DEF,
  type DomainClassification,
} from "./rules";
import { parseAndValidateToken, tokenizeRawInput } from "./validator";

export interface RunSegmentationParams {
  rawText: string;
  options?: Partial<FilterOptions>;
  executionMode?: ExecutionMode;
  sourceFileName?: string;
  sourceBytes?: number;
}

/**
 * Deterministic 5-stage email segmentation engine:
 * 1. Tokenization & delimiter normalization
 * 2. Wrapper cleaning & RFC syntax validation + Disposable + Role checks
 * 3. Canonical deduplication (O(1) Set lookup)
 * 4. O(1) memoized P0->P8 domain routing cascade
 * 5. Telemetry & exact domain frequency aggregation
 */
export function runSegmentationEngine(params: RunSegmentationParams): SegmentationResult {
  const startTime = typeof performance !== "undefined" ? performance.now() : Date.now();

  const options: FilterOptions = {
    ...DEFAULT_FILTER_OPTIONS,
    ...(params.options ?? {}),
  };

  const executionMode: ExecutionMode = params.executionMode ?? "server-api";
  const sourceFileName = params.sourceFileName ?? "direct-stream.txt";
  const sourceBytes =
    params.sourceBytes ??
    (typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(params.rawText).byteLength
      : params.rawText.length);

  // Stage 1: Tokenize raw input stream
  const tokens = tokenizeRawInput(params.rawText);

  const seenCanonical = new Set<string>();
  const domainClassificationCache = new Map<string, DomainClassification>();
  const exactDomainCounts = new Map<string, { count: number; bucketId: BucketId }>();

  const bucketEmails: Record<BucketId, string[]> = {
    p0_custom: [],
    gmail: [],
    yahoo: [],
    outlook: [],
    icloud: [],
    aol: [],
    corporate: [],
    institutional: [],
    other: [],
  };

  const bucketDomainCounts: Record<BucketId, Map<string, number>> = {
    p0_custom: new Map(),
    gmail: new Map(),
    yahoo: new Map(),
    outlook: new Map(),
    icloud: new Map(),
    aol: new Map(),
    corporate: new Map(),
    institutional: new Map(),
    other: new Map(),
  };

  const validRecords: ValidEmailRecord[] = [];
  const rejectedRecords: RejectedRecord[] = [];
  let duplicatesRemoved = 0;

  // Stages 2, 3, and 4: Validate -> Deduplicate -> Classify
  for (let i = 0; i < tokens.length; i++) {
    const { lineNumber, token } = tokens[i];
    const outcome = parseAndValidateToken(token, options);

    if (!outcome.ok) {
      rejectedRecords.push({
        lineNumber,
        rawToken: outcome.rawToken,
        normalizedCandidate: outcome.normalizedCandidate,
        reasonCode: outcome.reasonCode,
        reasonDetail: outcome.reasonDetail,
      });
      continue;
    }

    const dedupeKey = outcome.canonicalEmail.toLowerCase();
    if (options.deduplicate) {
      if (seenCanonical.has(dedupeKey)) {
        duplicatesRemoved++;
        continue;
      }
      seenCanonical.add(dedupeKey);
    }

    let classification = domainClassificationCache.get(outcome.domain);
    if (!classification) {
      classification = classifyDomain(outcome.domain, options);
      domainClassificationCache.set(outcome.domain, classification);
    }

    const { bucketId, matchedRule } = classification;
    const ruleDef =
      bucketId === "p0_custom"
        ? P0_CUSTOM_RULE_DEF
        : DOMAIN_RULES.find((r) => r.id === bucketId)!;

    bucketEmails[bucketId].push(outcome.canonicalEmail);

    const bDomMap = bucketDomainCounts[bucketId];
    bDomMap.set(outcome.domain, (bDomMap.get(outcome.domain) ?? 0) + 1);

    const globalDom = exactDomainCounts.get(outcome.domain);
    if (globalDom) {
      globalDom.count += 1;
    } else {
      exactDomainCounts.set(outcome.domain, { count: 1, bucketId });
    }

    validRecords.push({
      email: outcome.canonicalEmail,
      localPart: outcome.localPart,
      domain: outcome.domain,
      bucketId,
      priority: ruleDef.priority,
      matchedRule,
      sourceLine: lineNumber,
      isRoleAccount: outcome.isRoleAccount,
    });
  }

  // Stage 5: Aggregate bucket summaries & telemetry
  const totalValid = validRecords.length;
  const buckets = {} as Record<BucketId, BucketSummary>;
  const orderedBuckets: BucketSummary[] = [];

  const activeRulesList =
    options.customP0Rules && options.customP0Rules.length > 0
      ? [P0_CUSTOM_RULE_DEF, ...DOMAIN_RULES]
      : DOMAIN_RULES;

  for (const rule of activeRulesList) {
    const emails = bucketEmails[rule.id];
    const count = emails.length;
    const shareOfValidPct =
      totalValid > 0 ? Number(((count / totalValid) * 100).toFixed(2)) : 0;

    const domMap = bucketDomainCounts[rule.id];
    const topDomains = Array.from(domMap.entries())
      .map(([domain, c]) => ({ domain, count: c }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const summary: BucketSummary = {
      id: rule.id,
      priority: rule.priority,
      rank: rule.rank,
      label: rule.label,
      shortLabel: rule.shortLabel,
      accentHex: rule.accentHex,
      badgeBgHex: rule.badgeBgHex,
      count,
      shareOfValidPct,
      emails,
      samplePreview: emails.slice(0, options.previewLimit),
      topDomains,
    };

    buckets[rule.id] = summary;
    orderedBuckets.push(summary);
  }

  // If p0_custom wasn't included in activeRulesList, populate a 0-count summary for typing completeness
  if (!buckets.p0_custom) {
    buckets.p0_custom = {
      id: P0_CUSTOM_RULE_DEF.id,
      priority: P0_CUSTOM_RULE_DEF.priority,
      rank: P0_CUSTOM_RULE_DEF.rank,
      label: P0_CUSTOM_RULE_DEF.label,
      shortLabel: P0_CUSTOM_RULE_DEF.shortLabel,
      accentHex: P0_CUSTOM_RULE_DEF.accentHex,
      badgeBgHex: P0_CUSTOM_RULE_DEF.badgeBgHex,
      count: 0,
      shareOfValidPct: 0,
      emails: [],
      samplePreview: [],
      topDomains: [],
    };
  }

  // Global top 25 domains across valid leads
  const topDomains: DomainFrequency[] = Array.from(exactDomainCounts.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 25)
    .map(([domain, info]) => {
      const rule =
        info.bucketId === "p0_custom"
          ? P0_CUSTOM_RULE_DEF
          : DOMAIN_RULES.find((r) => r.id === info.bucketId)!;
      return {
        domain,
        count: info.count,
        bucketId: info.bucketId,
        priority: rule.priority,
        shareOfValidPct:
          totalValid > 0 ? Number(((info.count / totalValid) * 100).toFixed(2)) : 0,
      };
    });

  const consumerCount =
    buckets.gmail.count +
    buckets.yahoo.count +
    buckets.outlook.count +
    buckets.icloud.count +
    buckets.aol.count +
    buckets.other.count;

  const corporateSharePct =
    totalValid > 0 ? Number(((buckets.corporate.count / totalValid) * 100).toFixed(1)) : 0;
  const consumerWebmailSharePct =
    totalValid > 0 ? Number(((consumerCount / totalValid) * 100).toFixed(1)) : 0;
  const institutionalSharePct =
    totalValid > 0 ? Number(((buckets.institutional.count / totalValid) * 100).toFixed(1)) : 0;

  const endTime = typeof performance !== "undefined" ? performance.now() : Date.now();
  const durationMs = Math.max(0.1, Number((endTime - startTime).toFixed(2)));
  const throughputPerSec = Math.round((tokens.length / durationMs) * 1000);

  return {
    telemetry: {
      totalTokensScanned: tokens.length,
      validUniqueCount: totalValid,
      duplicatesRemoved,
      rejectedMalformedCount: rejectedRecords.length,
      uniqueDomainsCount: exactDomainCounts.size,
      corporateSharePct,
      consumerWebmailSharePct,
      institutionalSharePct,
      durationMs,
      throughputPerSec,
      executionMode,
      sourceFileName,
      sourceBytes,
    },
    optionsApplied: options,
    buckets,
    orderedBuckets,
    records: validRecords,
    rejected: rejectedRecords,
    topDomains,
  };
}
