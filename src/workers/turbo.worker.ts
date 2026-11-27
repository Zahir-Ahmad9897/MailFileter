/// <reference lib="webworker" />

import {
  classifyDomain,
  DEFAULT_FILTER_OPTIONS,
  DOMAIN_RULES,
  P0_CUSTOM_RULE_DEF,
  type DomainClassification,
} from "@/lib/rules";
import { parseAndValidateToken } from "@/lib/validator";
import type {
  BucketId,
  BucketSummary,
  DomainFrequency,
  FilterOptions,
  RejectedRecord,
  SegmentationResult,
  ValidEmailRecord,
} from "@/types/mailfilter";

export interface TurboWorkerRequest {
  requestId: number;
  rawText: string;
  options: FilterOptions;
  sourceFileName: string;
  sourceBytes: number;
}

export interface TurboWorkerProgressMessage {
  type: "progress";
  requestId: number;
  bytesProcessed: number;
  totalBytes: number;
  percent: number;
  liveTokensPerSec: number;
}

export interface TurboWorkerResponse {
  type: "done";
  requestId: number;
  ok: true;
  result: SegmentationResult;
}

export interface TurboWorkerErrorResponse {
  type: "done";
  requestId: number;
  ok: false;
  error: string;
}

export type TurboWorkerOutgoingMessage =
  | TurboWorkerProgressMessage
  | TurboWorkerResponse
  | TurboWorkerErrorResponse;

self.onmessage = (event: MessageEvent<TurboWorkerRequest>) => {
  const { requestId, rawText, options, sourceFileName, sourceBytes } = event.data;
  const startTime = performance.now();

  try {
    const activeOptions: FilterOptions = {
      ...DEFAULT_FILTER_OPTIONS,
      ...options,
    };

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
    let tokensCount = 0;
    let bytesProcessed = 0;

    // Line-aligned streaming scanning with zero large token-array allocation
    const lines = rawText.split(/\r?\n/);
    const totalLines = lines.length;

    for (let i = 0; i < totalLines; i++) {
      const line = lines[i];
      const lineNumber = i + 1;
      bytesProcessed += line.length + 1;

      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) {
        continue;
      }

      // Split line by comma, semicolon, tab, pipe
      const fragments = trimmed.split(/[,;\t|]+/);
      for (const frag of fragments) {
        const item = frag.trim();
        if (!item) continue;

        let tokensToProcess: string[] = [item];

        if (/\s/.test(item)) {
          const angleMatches = item.match(/<([^<>\s]+@[^<>\s]+)>/g);
          if (angleMatches && angleMatches.length > 0) {
            tokensToProcess = angleMatches;
          } else {
            const spaceParts = item.split(/\s+/).filter((p) => p.includes("@"));
            if (spaceParts.length > 0) {
              tokensToProcess = spaceParts;
            }
          }
        }

        for (const token of tokensToProcess) {
          tokensCount++;

          // Emit progress every 25,000 tokens
          if (tokensCount % 25000 === 0) {
            const elapsedMs = performance.now() - startTime;
            const liveTokensPerSec =
              elapsedMs > 0 ? Math.round((tokensCount / elapsedMs) * 1000) : 0;
            const percent = Math.min(
              99.9,
              Number(((bytesProcessed / Math.max(1, sourceBytes)) * 100).toFixed(1))
            );

            const progressMsg: TurboWorkerProgressMessage = {
              type: "progress",
              requestId,
              bytesProcessed,
              totalBytes: sourceBytes,
              percent,
              liveTokensPerSec,
            };
            self.postMessage(progressMsg);
          }

          const outcome = parseAndValidateToken(token, activeOptions);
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
          if (activeOptions.deduplicate) {
            if (seenCanonical.has(dedupeKey)) {
              duplicatesRemoved++;
              continue;
            }
            seenCanonical.add(dedupeKey);
          }

          let classification = domainClassificationCache.get(outcome.domain);
          if (!classification) {
            classification = classifyDomain(outcome.domain, activeOptions);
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
      }
    }

    // Aggregate final bucket metrics
    const totalValid = validRecords.length;
    const buckets = {} as Record<BucketId, BucketSummary>;
    const orderedBuckets: BucketSummary[] = [];

    const activeRulesList =
      activeOptions.customP0Rules && activeOptions.customP0Rules.length > 0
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
        samplePreview: emails.slice(0, activeOptions.previewLimit),
        topDomains,
      };

      buckets[rule.id] = summary;
      orderedBuckets.push(summary);
    }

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

    const endTime = performance.now();
    const durationMs = Math.max(0.1, Number((endTime - startTime).toFixed(2)));
    const throughputPerSec = Math.round((tokensCount / durationMs) * 1000);

    const result: SegmentationResult = {
      telemetry: {
        totalTokensScanned: tokensCount,
        validUniqueCount: totalValid,
        duplicatesRemoved,
        rejectedMalformedCount: rejectedRecords.length,
        uniqueDomainsCount: exactDomainCounts.size,
        corporateSharePct,
        consumerWebmailSharePct,
        institutionalSharePct,
        durationMs,
        throughputPerSec,
        executionMode: "client-turbo-worker",
        sourceFileName,
        sourceBytes,
      },
      optionsApplied: activeOptions,
      buckets,
      orderedBuckets,
      records: validRecords,
      rejected: rejectedRecords,
      topDomains,
    };

    const payload: TurboWorkerResponse = {
      type: "done",
      requestId,
      ok: true,
      result,
    };
    self.postMessage(payload);
  } catch (err) {
    const payload: TurboWorkerErrorResponse = {
      type: "done",
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : "Unknown Web Worker segmentation error",
    };
    self.postMessage(payload);
  }
};
