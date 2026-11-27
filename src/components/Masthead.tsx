"use client";

import React from "react";
import { ENGINE_VERSION } from "@/lib/rules";
import type { ExecutionMode } from "@/types/mailfilter";

interface MastheadProps {
  executionMode?: ExecutionMode;
  onLoadSample: () => void;
  onClearAll: () => void;
  hasData: boolean;
}

export function Masthead({
  executionMode,
  onLoadSample,
  onClearAll,
  hasData,
}: MastheadProps) {
  return (
    <header className="mf-masthead">
      <div className="mf-masthead-inner">
        <div className="mf-brand-block">
          <div className="mf-kicker-row">
            <span className="mf-badge-mono">DETERMINISTIC ENGINE v{ENGINE_VERSION}</span>
            <span className="mf-status-pill">
              <span className="mf-status-dot" aria-hidden="true" />
              {executionMode === "client-turbo-worker"
                ? "TURBO WEB WORKER ACTIVE"
                : "NEXT.JS HYBRID RUNTIME READY"}
            </span>
          </div>
          <h1 className="mf-title">MailFilter Studio</h1>
          <p className="mf-subtitle">
            Deterministic email domain segmentation, RFC syntax hygiene, and high-throughput
            lead telemetry workbench.
          </p>
        </div>

        <div className="mf-masthead-actions">
          <button
            type="button"
            className="mf-btn mf-btn-secondary"
            onClick={onLoadSample}
          >
            Load 36-Row Mixed Sample
          </button>
          {hasData && (
            <button
              type="button"
              className="mf-btn mf-btn-ghost"
              onClick={onClearAll}
            >
              Reset Workbench
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
