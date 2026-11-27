"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { runSegmentationEngine } from "@/lib/engine";
import { DEFAULT_FILTER_OPTIONS } from "@/lib/rules";
import type { FilterOptions, SegmentationResult } from "@/types/mailfilter";
import type {
  TurboWorkerOutgoingMessage,
  TurboWorkerRequest,
} from "@/workers/turbo.worker";

const SERVER_PAYLOAD_CEILING_BYTES = 3.8 * 1024 * 1024;

export interface LiveWorkerProgress {
  bytesProcessed: number;
  totalBytes: number;
  percent: number;
  liveTokensPerSec: number;
}

export function useMailFilterEngine() {
  const [options, setOptions] = useState<FilterOptions>(DEFAULT_FILTER_OPTIONS);
  const [result, setResult] = useState<SegmentationResult | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<LiveWorkerProgress | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const requestSeqRef = useRef<number>(0);

  const spawnWorker = useCallback(() => {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      return null;
    }
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    try {
      const worker = new Worker(
        new URL("../workers/turbo.worker.ts", import.meta.url)
      );
      workerRef.current = worker;
      return worker;
    } catch {
      workerRef.current = null;
      return null;
    }
  }, []);

  useEffect(() => {
    spawnWorker();
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, [spawnWorker]);

  const abortRun = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setIsProcessing(false);
    setProgress(null);
    setErrorMessage("Operation canceled by user.");
    spawnWorker();
  }, [spawnWorker]);

  const executeSegmentation = useCallback(
    async (
      rawText: string,
      sourceFileName = "direct-stream.txt",
      overrideOptions?: FilterOptions
    ): Promise<SegmentationResult | null> => {
      const activeOptions = overrideOptions ?? options;
      const trimmed = rawText.trim();
      if (!trimmed) {
        setErrorMessage("Provide at least one email address or drop a .txt / .csv file.");
        return null;
      }

      setIsProcessing(true);
      setErrorMessage(null);
      setProgress(null);

      const byteSize = new TextEncoder().encode(rawText).byteLength;
      const reqId = ++requestSeqRef.current;

      // Route A: Large file (> 3.8 MB) -> Dedicated Web Worker Turbo Mode with Streaming Progress
      if (byteSize > SERVER_PAYLOAD_CEILING_BYTES) {
        let worker = workerRef.current;
        if (!worker) {
          worker = spawnWorker();
        }

        if (worker) {
          return new Promise<SegmentationResult | null>((resolve) => {
            const handleMessage = (ev: MessageEvent<TurboWorkerOutgoingMessage>) => {
              const msg = ev.data;
              if (msg.requestId !== reqId) return;

              if (msg.type === "progress") {
                setProgress({
                  bytesProcessed: msg.bytesProcessed,
                  totalBytes: msg.totalBytes,
                  percent: msg.percent,
                  liveTokensPerSec: msg.liveTokensPerSec,
                });
                return;
              }

              if (msg.type === "done") {
                worker?.removeEventListener("message", handleMessage);
                setIsProcessing(false);
                setProgress(null);
                if (msg.ok) {
                  setResult(msg.result);
                  resolve(msg.result);
                } else {
                  setErrorMessage(msg.error);
                  resolve(null);
                }
              }
            };

            worker.addEventListener("message", handleMessage);
            const req: TurboWorkerRequest = {
              requestId: reqId,
              rawText,
              options: activeOptions,
              sourceFileName,
              sourceBytes: byteSize,
            };
            worker.postMessage(req);
          });
        }

        // Synchronous fallback if browser blocks Web Workers
        const syncRes = runSegmentationEngine({
          rawText,
          options: activeOptions,
          executionMode: "client-sync-fallback",
          sourceFileName,
          sourceBytes: byteSize,
        });
        setResult(syncRes);
        setIsProcessing(false);
        setProgress(null);
        return syncRes;
      }

      // Route B: Standard payload (<= 3.8 MB) -> Next.js App Router API (/api/filter)
      try {
        const response = await fetch("/api/filter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rawText,
            fileName: sourceFileName,
            options: activeOptions,
          }),
        });

        if (!response.ok) {
          const errBody = await response.json().catch(() => ({}));
          throw new Error(
            (errBody as { error?: string }).error ||
              `Server responded with HTTP ${response.status}`
          );
        }

        const data = (await response.json()) as SegmentationResult;
        setResult(data);
        setIsProcessing(false);
        setProgress(null);
        return data;
      } catch {
        const fallbackRes = runSegmentationEngine({
          rawText,
          options: activeOptions,
          executionMode: "client-sync-fallback",
          sourceFileName,
          sourceBytes: byteSize,
        });
        setResult(fallbackRes);
        setIsProcessing(false);
        setProgress(null);
        return fallbackRes;
      }
    },
    [options, spawnWorker]
  );

  const resetResults = useCallback(() => {
    setResult(null);
    setErrorMessage(null);
    setProgress(null);
  }, []);

  return {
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
  };
}
