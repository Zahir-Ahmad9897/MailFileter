/** Browser-safe CSV/TXT builders for deliverability results. */

import { REASON_LABELS, type DeliverabilityResult, type DeliverabilityStatus } from "./types";

const CSV_HEADER = ["email", "input", "status", "reason", "reason_label", "detail", "domain", "mx_host", "role_account"];

function csvCell(value: string | boolean | null): string {
  const s = value === null ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function filterByStatus(
  results: readonly DeliverabilityResult[],
  status: DeliverabilityStatus | "all"
): DeliverabilityResult[] {
  return status === "all" ? [...results] : results.filter((r) => r.status === status);
}

export function buildDeliverabilityCsv(
  results: readonly DeliverabilityResult[],
  status: DeliverabilityStatus | "all" = "all"
): string {
  const rows = filterByStatus(results, status).map((r) =>
    [
      csvCell(r.email ?? ""),
      csvCell(r.input),
      csvCell(r.status),
      csvCell(r.reason),
      csvCell(REASON_LABELS[r.reason]),
      csvCell(r.detail),
      csvCell(r.domain),
      csvCell(r.mxHost),
      csvCell(r.isRoleAccount),
    ].join(",")
  );
  return [CSV_HEADER.join(","), ...rows].join("\r\n") + "\r\n";
}

/** One address per line; invalid inputs fall back to the raw input. */
export function buildDeliverabilityTxt(
  results: readonly DeliverabilityResult[],
  status: DeliverabilityStatus | "all" = "all"
): string {
  const lines = filterByStatus(results, status).map((r) => r.email ?? r.input);
  return lines.length ? lines.join("\n") + "\n" : "";
}
