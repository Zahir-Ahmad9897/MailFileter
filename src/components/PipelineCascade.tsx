"use client";

import React, { useState } from "react";
import { DOMAIN_RULES } from "@/lib/rules";
import type { BucketId, BucketSummary } from "@/types/mailfilter";

interface PipelineCascadeProps {
  buckets?: Record<BucketId, BucketSummary>;
  selectedBucket: BucketId | "all";
  onSelectBucket: (bucketId: BucketId | "all") => void;
}

export function PipelineCascade({
  buckets,
  selectedBucket,
  onSelectBucket,
}: PipelineCascadeProps) {
  const [inspectedRuleId, setInspectedRuleId] = useState<BucketId>("gmail");
  const activeRule =
    DOMAIN_RULES.find((r) => r.id === inspectedRuleId) ?? DOMAIN_RULES[0];

  return (
    <section className="mf-card mf-cascade-section" aria-label="Priority Routing Cascade">
      <div className="mf-section-header">
        <div>
          <span className="mf-eyebrow">STAGE 04 — DETERMINISTIC PRECEDENCE ENGINE</span>
          <h2 className="mf-section-title">P1 → P8 Priority Routing Cascade</h2>
        </div>
        <p className="mf-section-hint">
          Click any priority node to inspect matching rules or filter the audit table below.
        </p>
      </div>

      <div className="mf-cascade-track" role="list">
        {DOMAIN_RULES.map((rule) => {
          const count = buckets?.[rule.id]?.count ?? 0;
          const isInspected = inspectedRuleId === rule.id;
          const isFiltered = selectedBucket === rule.id;

          return (
            <button
              key={rule.id}
              type="button"
              role="listitem"
              onClick={() => {
                setInspectedRuleId(rule.id);
                onSelectBucket(isFiltered ? "all" : rule.id);
              }}
              className={`mf-cascade-node ${isInspected ? "is-inspected" : ""} ${
                isFiltered ? "is-filtered" : ""
              }`}
              style={{
                borderTopColor: rule.accentHex,
              }}
            >
              <div className="mf-node-top">
                <span
                  className="mf-priority-tag"
                  style={{
                    backgroundColor: rule.badgeBgHex,
                    color: rule.accentHex,
                  }}
                >
                  {rule.priority}
                </span>
                <span className="mf-node-count">{count.toLocaleString()}</span>
              </div>
              <div className="mf-node-label">{rule.shortLabel}</div>
              <div className="mf-node-hint">{rule.patternHints[0]}</div>
            </button>
          );
        })}
      </div>

      <div className="mf-rule-inspector-bar">
        <div className="mf-rule-inspector-meta">
          <span
            className="mf-priority-tag"
            style={{
              backgroundColor: activeRule.badgeBgHex,
              color: activeRule.accentHex,
            }}
          >
            {activeRule.priority} · {activeRule.label}
          </span>
          <span className="mf-rule-desc">{activeRule.matchDescription}</span>
        </div>
        <div className="mf-rule-hints">
          {activeRule.patternHints.map((hint) => (
            <code key={hint} className="mf-code-chip">
              {hint}
            </code>
          ))}
        </div>
      </div>
    </section>
  );
}
