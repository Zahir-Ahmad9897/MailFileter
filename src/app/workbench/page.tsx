"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AuditInspector } from "@/components/AuditInspector";
import { CustomP0Drawer } from "@/components/CustomP0Drawer";
import { DomainBucketCard } from "@/components/DomainBucketCard";
import { IntakeConsole } from "@/components/IntakeConsole";
import { Masthead } from "@/components/Masthead";
import { PipelineCascade } from "@/components/PipelineCascade";
import { TelemetrySummary } from "@/components/TelemetrySummary";
import { useMailFilterEngine } from "@/hooks/useMailFilterEngine";
import {
  buildBucketCsv,
  buildBucketTsv,
  buildBucketTxt,
  buildCleanJson,
  buildMasterZipBytes,
  buildRejectedCsv,
} from "@/lib/exporters";
import { SAMPLE_EMAIL_DATASET } from "@/lib/sampleData";
import type {
  BucketId,
  CustomP0Rule,
  MxVerifyResponsePayload,
} from "@/types/mailfilter";

const LOCAL_STORAGE_P0_KEY = "mailfilter_p0_rules_v3";

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function MailFilterWorkbenchPage() {
  const [rawText, setRawText] = useState<string>(SAMPLE_EMAIL_DATASET);
  const [fileName, setFileName] = useState<string>("sample_leads.txt");
  const [selectedBucket, setSelectedBucket] = useState<BucketId | "all">("all");
  const [customP0Rules, setCustomP0Rules] = useState<CustomP0Rule[]>([]);
  const [isVerifyingMx, setIsVerifyingMx] = useState<boolean>(false);

  const {
    options,
    setOptions,
    result,
    setResult,
    isProcessing,
    errorMessage,
    progress,
    abortRun,
    executeSegmentation,
    resetResults,
  } = useMailFilterEngine();

  // Load custom P0 rules from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_P0_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as CustomP0Rule[];
        if (Array.isArray(parsed)) {
          setCustomP0Rules(parsed);
          setOptions((prev) => ({ ...prev, customP0Rules: parsed }));
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }, [setOptions]);

  const handleP0RulesChange = useCallback(
    (newRules: CustomP0Rule[]) => {
      setCustomP0Rules(newRules);
      setOptions((prev) => ({ ...prev, customP0Rules: newRules }));
      try {
        localStorage.setItem(LOCAL_STORAGE_P0_KEY, JSON.stringify(newRules));
      } catch {
        // Ignore localStorage quota errors
      }
    },
    [setOptions]
  );

  const handleRunFilter = useCallback(() => {
    setSelectedBucket("all");
    void executeSegmentation(rawText, fileName, {
      ...options,
      customP0Rules,
    });
  }, [executeSegmentation, rawText, fileName, options, customP0Rules]);

  const handleLoadSample = useCallback(() => {
    setRawText(SAMPLE_EMAIL_DATASET);
    setFileName("sample_leads.txt");
    setSelectedBucket("all");
    void executeSegmentation(SAMPLE_EMAIL_DATASET, "sample_leads.txt", {
      ...options,
      customP0Rules,
    });
  }, [executeSegmentation, options, customP0Rules]);

  const handleClearAll = useCallback(() => {
    setRawText("");
    setFileName("direct-stream.txt");
    setSelectedBucket("all");
    resetResults();
  }, [resetResults]);

  const handleFileLoaded = useCallback(
    (content: string, name: string) => {
      setRawText(content);
      setFileName(name);
      setSelectedBucket("all");
      void executeSegmentation(content, name, {
        ...options,
        customP0Rules,
      });
    },
    [executeSegmentation, options, customP0Rules]
  );

  const handleExportTxt = useCallback(
    (bucketId: BucketId) => {
      if (!result) return;
      const content = buildBucketTxt(result, bucketId);
      triggerBrowserDownload(
        new Blob([content], { type: "text/plain;charset=utf-8" }),
        `${bucketId}_emails.txt`
      );
    },
    [result]
  );

  const handleExportCsv = useCallback(
    (bucketId: BucketId) => {
      if (!result) return;
      const content = buildBucketCsv(result, bucketId);
      triggerBrowserDownload(
        new Blob([content], { type: "text/csv;charset=utf-8" }),
        `${bucketId}_segmented.csv`
      );
    },
    [result]
  );

  const handleExportTsv = useCallback(
    (bucketId: BucketId) => {
      if (!result) return;
      const content = buildBucketTsv(result, bucketId);
      triggerBrowserDownload(
        new Blob([content], { type: "text/tab-separated-values;charset=utf-8" }),
        `${bucketId}_segmented.tsv`
      );
    },
    [result]
  );

  const handleDownloadMasterZip = useCallback(async () => {
    if (!result) return;
    const zipBytes = await buildMasterZipBytes(result);
    triggerBrowserDownload(
      new Blob([zipBytes as unknown as BlobPart], { type: "application/zip" }),
      "mailfilter_segmented_bundle.zip"
    );
  }, [result]);

  const handleDownloadMasterCsv = useCallback(() => {
    if (!result) return;
    const csv = buildBucketCsv(result, "all");
    triggerBrowserDownload(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      "master_segmented_leads.csv"
    );
  }, [result]);

  const handleDownloadMasterTsv = useCallback(() => {
    if (!result) return;
    const tsv = buildBucketTsv(result, "all");
    triggerBrowserDownload(
      new Blob([tsv], { type: "text/tab-separated-values;charset=utf-8" }),
      "master_segmented_leads.tsv"
    );
  }, [result]);

  const handleDownloadMasterJson = useCallback(() => {
    if (!result) return;
    const json = buildCleanJson(result);
    triggerBrowserDownload(
      new Blob([json], { type: "application/json;charset=utf-8" }),
      "master_clean_leads.json"
    );
  }, [result]);

  const handleDownloadRejectedCsv = useCallback(() => {
    if (!result) return;
    const csv = buildRejectedCsv(result);
    triggerBrowserDownload(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      "rejected_malformed_audit.csv"
    );
  }, [result]);

  // Corporate MX record verification handler
  const handleVerifyCorporateMx = useCallback(async () => {
    if (!result) return;
    const corporateRecords = result.records.filter((r) => r.bucketId === "corporate");
    if (corporateRecords.length === 0) return;

    const uniqueCorporateDomains = Array.from(
      new Set(corporateRecords.map((r) => r.domain))
    ).slice(0, 100);

    setIsVerifyingMx(true);
    try {
      const resp = await fetch("/api/verify-mx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domains: uniqueCorporateDomains }),
      });

      if (!resp.ok) {
        throw new Error(`MX verification failed with HTTP ${resp.status}`);
      }

      const data = (await resp.json()) as MxVerifyResponsePayload;
      const domainStatusMap = new Map<string, "verified" | "failed">();
      for (const item of data.results) {
        // A temporary DNS failure is not evidence the domain is dead: leave it unverified.
        if (item.status === "unknown") continue;
        domainStatusMap.set(item.domain, item.hasMx ? "verified" : "failed");
      }

      // Update valid records in place
      const updatedRecords = result.records.map((rec) => {
        if (rec.bucketId === "corporate" && domainStatusMap.has(rec.domain)) {
          return {
            ...rec,
            mxStatus: domainStatusMap.get(rec.domain),
          };
        }
        return rec;
      });

      setResult({
        ...result,
        records: updatedRecords,
      });
    } catch (err) {
      console.error("MX verification error:", err);
    } finally {
      setIsVerifyingMx(false);
    }
  }, [result, setResult]);

  return (
    <div className="mf-app-shell">
      <Masthead
        executionMode={result?.telemetry.executionMode}
        onLoadSample={handleLoadSample}
        onClearAll={handleClearAll}
        hasData={Boolean(rawText.trim() || result)}
      />

      <main className="mf-main-content">
        <IntakeConsole
          rawText={rawText}
          onRawTextChange={setRawText}
          fileName={fileName}
          onFileLoaded={handleFileLoaded}
          options={options}
          onOptionsChange={setOptions}
          isProcessing={isProcessing}
          errorMessage={errorMessage}
          onRunFilter={handleRunFilter}
          progress={progress}
          onAbortRun={abortRun}
        />

        {/* Collapsible Custom P0 Priority Rule Drawer */}
        <CustomP0Drawer
          customRules={customP0Rules}
          onChange={handleP0RulesChange}
        />

        {result && (
          <>
            <TelemetrySummary
              result={result}
              selectedBucket={selectedBucket}
              onSelectBucket={setSelectedBucket}
              onDownloadMasterZip={handleDownloadMasterZip}
              onDownloadMasterCsv={handleDownloadMasterCsv}
              onDownloadMasterTsv={handleDownloadMasterTsv}
              onDownloadMasterJson={handleDownloadMasterJson}
              onDownloadRejectedCsv={handleDownloadRejectedCsv}
            />

            <PipelineCascade
              buckets={result.buckets}
              selectedBucket={selectedBucket}
              onSelectBucket={setSelectedBucket}
            />

            <section className="mf-buckets-grid-section" aria-labelledby="buckets-heading">
              <div className="mf-section-header">
                <h2 id="buckets-heading" className="mf-section-title">
                  Segmented Domain Buckets
                </h2>
                <p className="mf-section-subtitle">
                  Deterministic P0 &rarr; P8 cascade isolation. Download individual lists or
                  inspect specific email addresses.
                </p>
              </div>

              <div className="mf-bucket-cards-grid">
                {result.orderedBuckets.map((bucket) => {
                  const isVisible =
                    selectedBucket === "all" || selectedBucket === bucket.id;
                  if (!isVisible) return null;

                  return (
                    <DomainBucketCard
                      key={bucket.id}
                      bucket={bucket}
                      isSelected={selectedBucket === bucket.id}
                      onInspect={(bId) => setSelectedBucket(selectedBucket === bId ? "all" : bId)}
                      onExportTxt={() => handleExportTxt(bucket.id)}
                      onExportCsv={() => handleExportCsv(bucket.id)}
                      onExportTsv={() => handleExportTsv(bucket.id)}
                      onVerifyCorporateMx={
                        bucket.id === "corporate" ? handleVerifyCorporateMx : undefined
                      }
                      isVerifyingMx={isVerifyingMx}
                    />
                  );
                })}
              </div>
            </section>

            <AuditInspector
              result={result}
              selectedBucket={selectedBucket}
              onSelectBucket={setSelectedBucket}
            />
          </>
        )}
      </main>
    </div>
  );
}
