"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { useDeliverabilityCheck } from "@/hooks/useDeliverabilityCheck";
import { buildDeliverabilityCsv, buildDeliverabilityTxt } from "@/lib/deliverability/export";
import {
  REASON_LABELS,
  statusForReason,
  type DeliverabilityReason,
  type DeliverabilityStatus,
} from "@/lib/deliverability/types";

interface DeliverabilityPanelProps {
  /** Address candidates from the cleaning step (clean + rejected addresses). */
  emails: readonly string[];
  stepLabel: string;
  /** Start checking as soon as a new list arrives (skipped when an access key is required). */
  autoStart?: boolean;
}

function download(content: string, filename: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const STATUS_META: Record<DeliverabilityStatus, { label: string; sub: string; className: string }> = {
  active: { label: "Active", sub: "Mail server confirmed the mailbox", className: "mf-stat-valid" },
  inactive: { label: "Inactive", sub: "Will bounce — safe to drop", className: "mf-stat-rejected" },
  unknown: { label: "Unknown", sub: "Could not be confirmed either way", className: "mf-stat-dupes" },
};

export function DeliverabilityPanel({ emails, stepLabel, autoStart = false }: DeliverabilityPanelProps) {
  const { capabilities, capabilitiesError, state, start, resume, stop, reset } = useDeliverabilityCheck(emails);
  const [apiKey, setApiKey] = useState("");
  const keyInputId = useId();

  // Auto-start once per uploaded list; "Start over" does not immediately restart.
  const autoStartedFor = useRef<readonly string[] | null>(null);
  useEffect(() => {
    if (!autoStart || !capabilities || capabilities.requiresApiKey) return;
    if (state.phase !== "idle" || emails.length === 0) return;
    if (autoStartedFor.current === emails) return;
    autoStartedFor.current = emails;
    start("");
  }, [autoStart, capabilities, state.phase, emails, start]);

  const counts = useMemo(() => {
    const c = { active: 0, inactive: 0, unknown: 0 };
    const byReason = new Map<DeliverabilityReason, number>();
    for (const r of state.results) {
      c[r.status]++;
      byReason.set(r.reason, (byReason.get(r.reason) ?? 0) + 1);
    }
    const reasons = [...byReason.entries()].sort((a, b) => b[1] - a[1]);
    return { ...c, reasons };
  }, [state.results]);

  const checked = state.results.length;
  const percent = state.total > 0 ? (checked / state.total) * 100 : 0;
  const mailboxEnabled = capabilities?.mailboxCheck === "reacher";
  const hasResults = checked > 0;
  const partial = state.remaining.length > 0;
  const fileSuffix = partial ? "_partial" : "";

  return (
    <section className="mf-simple-card" aria-labelledby={`${keyInputId}-title`}>
      <div className="mf-simple-card-header">
        <div className="mf-simple-card-title-group">
          <span className="mf-simple-step-num">{stepLabel}</span>
          <h2 id={`${keyInputId}-title`} className="mf-simple-card-title">
            Check Active vs Inactive
          </h2>
        </div>
      </div>

      <p className="mf-deliv-intro">
        {mailboxEnabled ? (
          <>
            Looks up each domain&apos;s mail server, then asks it whether each mailbox exists. No email is sent.
            Addresses are sent to this app&apos;s server and your verification server.
          </>
        ) : (
          <>
            Looks up each domain&apos;s mail server and marks dead domains <strong>Inactive</strong>. The mailbox-level
            check is <strong>not configured</strong> on this server (<code>REACHER_URL</code>), so addresses on working
            domains stay <strong>Unknown</strong> rather than being guessed as active.
          </>
        )}
      </p>

      {capabilitiesError && (
        <div className="mf-simple-error-banner" role="alert">
          <span>{capabilitiesError}</span>
        </div>
      )}

      {capabilities?.requiresApiKey && (
        <div className="mf-deliv-key-row">
          <label htmlFor={keyInputId}>Access key</label>
          <input
            id={keyInputId}
            type="password"
            autoComplete="off"
            className="mf-deliv-key-input"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Required by this deployment"
          />
        </div>
      )}

      <div className="mf-simple-action-row">
        <div className="mf-action-buttons-group">
          {state.phase === "idle" && (
            <button
              type="button"
              className="mf-simple-submit-btn"
              onClick={() => start(apiKey)}
              disabled={emails.length === 0 || !capabilities}
            >
              Check {emails.length.toLocaleString()} email{emails.length === 1 ? "" : "s"}
            </button>
          )}
          {state.phase === "running" && (
            <button type="button" className="mf-btn-pill mf-btn-pill-danger" onClick={stop}>
              Stop
            </button>
          )}
          {(state.phase === "paused" || state.phase === "error") && partial && (
            <button type="button" className="mf-simple-submit-btn" onClick={() => resume(apiKey)}>
              Resume ({state.remaining.length.toLocaleString()} left)
            </button>
          )}
          {state.phase !== "idle" && state.phase !== "running" && (
            <button type="button" className="mf-btn-pill mf-btn-pill-subtle" onClick={reset}>
              Start over
            </button>
          )}
        </div>
      </div>

      {(state.phase === "running" || state.phase === "paused") && (
        <div className="mf-worker-progress-box">
          <div className="mf-progress-header">
            <div className="mf-progress-label" aria-live="polite">
              {state.phase === "running" && <span className="mf-status-dot-pulse" aria-hidden="true" />}
              <strong>
                {state.phase === "running" ? "Checking" : "Paused"}: {checked.toLocaleString()} of{" "}
                {state.total.toLocaleString()}
              </strong>
            </div>
          </div>
          <div
            className="mf-progress-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={state.total}
            aria-valuenow={checked}
            aria-label="Verification progress"
          >
            <div className="mf-progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}

      {state.error && (
        <div className="mf-simple-error-banner" role="alert">
          <span>{state.error}</span>
        </div>
      )}

      {hasResults && (
        <>
          <div className="mf-simple-stats-grid mf-deliv-stats">
            {(Object.keys(STATUS_META) as DeliverabilityStatus[]).map((s) => (
              <div key={s} className={`mf-simple-stat-box ${STATUS_META[s].className}`}>
                <span className="mf-stat-label">{STATUS_META[s].label}</span>
                <span className="mf-stat-value">{counts[s].toLocaleString()}</span>
                <span className="mf-stat-sub">{STATUS_META[s].sub}</span>
              </div>
            ))}
          </div>

          {partial && (
            <p className="mf-deliv-note">
              {state.remaining.length.toLocaleString()} address(es) not checked yet. Downloads contain only the
              addresses checked so far.
            </p>
          )}

          <table className="mf-simple-table mf-deliv-reasons">
            <caption className="mf-sr-only">Results by reason</caption>
            <thead>
              <tr>
                <th scope="col">Result</th>
                <th scope="col">Reason</th>
                <th scope="col">Count</th>
              </tr>
            </thead>
            <tbody>
              {counts.reasons.map(([reason, n]) => {
                const status = statusForReason(reason);
                return (
                  <tr key={reason}>
                    <td>
                      <span className={`mf-deliv-badge mf-deliv-badge-${status}`}>{STATUS_META[status].label}</span>
                    </td>
                    <td>{REASON_LABELS[reason]}</td>
                    <td className="mf-font-mono">{n.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="mf-export-buttons-grid mf-deliv-downloads">
            {(["active", "inactive", "unknown"] as const).map((s) => (
              <button
                key={s}
                type="button"
                className="mf-export-btn mf-export-btn-csv"
                disabled={counts[s] === 0}
                onClick={() =>
                  download(buildDeliverabilityCsv(state.results, s), `${s}_emails${fileSuffix}.csv`, "text/csv")
                }
              >
                <span className="mf-export-btn-ext">{STATUS_META[s].label}</span>
                <span className="mf-export-btn-desc">.CSV · {counts[s].toLocaleString()}</span>
              </button>
            ))}
            <button
              type="button"
              className="mf-export-btn mf-export-btn-txt"
              disabled={counts.active === 0}
              onClick={() =>
                download(buildDeliverabilityTxt(state.results, "active"), `active_emails${fileSuffix}.txt`, "text/plain")
              }
            >
              <span className="mf-export-btn-ext">Active</span>
              <span className="mf-export-btn-desc">.TXT · one per line</span>
            </button>
            <button
              type="button"
              className="mf-export-btn mf-export-btn-json"
              onClick={() =>
                download(buildDeliverabilityCsv(state.results, "all"), `all_checked${fileSuffix}.csv`, "text/csv")
              }
            >
              <span className="mf-export-btn-ext">All</span>
              <span className="mf-export-btn-desc">.CSV · with reasons</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}
