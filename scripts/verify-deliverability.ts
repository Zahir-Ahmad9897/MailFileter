/**
 * Bulk active/inactive verification for large lists (e.g. 50k addresses).
 *
 * Runs anywhere Node 22 runs — no serverless time limit. Every result is
 * appended to <out>/checkpoint.jsonl as it completes, so an interrupted run
 * (Ctrl+C, crash, reboot) resumes where it stopped instead of re-checking.
 *
 * Usage:
 *   pnpm verify:deliverability <input.txt|.csv|.tsv> [--out <dir>] [--domain-only]
 *                              [--concurrency <n>] [--retry-unknown]
 *
 * Mailbox-level checks use REACHER_URL / REACHER_SECRET from the environment, e.g.
 *   node --env-file=.env --import tsx scripts/verify-deliverability.ts leads.csv
 *
 * Output (in --out, default ./deliverability-out):
 *   active.csv  inactive.csv  unknown.csv  all.csv  summary.json  checkpoint.jsonl
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tokenizeRawInput } from "../src/lib/validator";
import { mailboxConfigFromEnv } from "../src/lib/deliverability/mailbox";
import { verifyEmails } from "../src/lib/deliverability/verify";
import { buildDeliverabilityCsv } from "../src/lib/deliverability/export";
import type { DeliverabilityReason, DeliverabilityResult } from "../src/lib/deliverability/types";

/** Unknown reasons worth re-checking later (transient), as opposed to catch-all / not configured. */
const TRANSIENT: ReadonlySet<DeliverabilityReason> = new Set([
  "DNS_TEMPORARY_FAILURE",
  "MAILBOX_CHECK_FAILED",
  "SMTP_UNREACHABLE",
]);

interface CliArgs {
  input: string;
  out: string;
  domainOnly: boolean;
  concurrency?: number;
  retryUnknown: boolean;
}

function usage(msg?: string): never {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error(
    "Usage: pnpm verify:deliverability <input-file> [--out <dir>] [--domain-only] [--concurrency <n>] [--retry-unknown]"
  );
  process.exit(2);
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { input: "", out: "deliverability-out", domainOnly: false, retryUnknown: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") args.out = argv[++i] ?? usage("--out needs a directory");
    else if (a === "--domain-only") args.domainOnly = true;
    else if (a === "--retry-unknown") args.retryUnknown = true;
    else if (a === "--concurrency") {
      const n = Number.parseInt(argv[++i] ?? "", 10);
      if (!Number.isFinite(n) || n < 1 || n > 50) usage("--concurrency must be 1-50");
      args.concurrency = n;
    } else if (a === "--help" || a === "-h") usage();
    else if (a.startsWith("--")) usage(`unknown option ${a}`);
    else if (!args.input) args.input = a;
    else usage(`unexpected argument ${a}`);
  }
  if (!args.input) usage("missing input file");
  return args;
}

function loadCheckpoint(file: string): Map<string, DeliverabilityResult> {
  const done = new Map<string, DeliverabilityResult>();
  if (!existsSync(file)) return done;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as DeliverabilityResult;
      if (r && typeof r.input === "string" && typeof r.status === "string") done.set(r.input.toLowerCase(), r);
    } catch {
      // A torn final line from a hard kill: that address is simply re-checked.
    }
  }
  return done;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(args.input);
  if (!existsSync(inputPath)) usage(`input file not found: ${inputPath}`);

  const outDir = path.resolve(args.out);
  mkdirSync(outDir, { recursive: true });
  const checkpointPath = path.join(outDir, "checkpoint.jsonl");

  // Only cells containing "@" are address candidates; other CSV columns (names, ids) are not emails.
  const allTokens = tokenizeRawInput(readFileSync(inputPath, "utf8")).map((t) => t.token.trim()).filter(Boolean);
  const tokens = allTokens.filter((t) => t.includes("@"));
  if (allTokens.length !== tokens.length) {
    console.log(`Ignored ${allTokens.length - tokens.length} non-address cell(s) (no "@").`);
  }
  const done = loadCheckpoint(checkpointPath);

  if (args.retryUnknown) {
    let dropped = 0;
    for (const [k, r] of done) {
      if (r.status === "unknown" && TRANSIENT.has(r.reason)) {
        done.delete(k);
        dropped++;
      }
    }
    console.log(`Re-checking ${dropped} transient unknown result(s).`);
  }

  const todo = tokens.filter((t) => !done.has(t.toLowerCase()));
  const { verifier, concurrency } = mailboxConfigFromEnv();
  const activeVerifier = args.domainOnly ? null : verifier;

  console.log(
    `Input: ${tokens.length} tokens · already done: ${tokens.length - todo.length} · to check: ${todo.length}\n` +
      `Mailbox check: ${activeVerifier ? `reacher (concurrency ${args.concurrency ?? concurrency})` : "disabled (domain-level only)"}`
  );
  if (!activeVerifier && !args.domainOnly) {
    console.log("Note: REACHER_URL is not set — deliverable domains will be reported as 'unknown', not 'active'.");
  }

  const ctrl = new AbortController();
  process.once("SIGINT", () => {
    console.log("\nStopping after in-flight checks… re-run the same command to resume.");
    ctrl.abort();
  });

  let lastLog = 0;
  const started = Date.now();
  const run = await verifyEmails(todo, {
    verifier: activeVerifier,
    mailboxConcurrency: args.concurrency ?? concurrency,
    signal: ctrl.signal,
    onResult: (r) => {
      appendFileSync(checkpointPath, JSON.stringify(r) + "\n");
      done.set(r.input.toLowerCase(), r);
    },
    onProgress: ({ done: n, total }) => {
      const t = Date.now();
      if (t - lastLog > 2000 || n === total) {
        lastLog = t;
        const rate = n / Math.max(1, (t - started) / 1000);
        process.stdout.write(`\r  ${n}/${total} checked · ${rate.toFixed(1)}/s   `);
      }
    },
  });
  process.stdout.write("\n");

  // Merge checkpoint + this run, in original input order, one row per unique input.
  const seen = new Set<string>();
  const all: DeliverabilityResult[] = [];
  for (const t of tokens) {
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    const r = done.get(k);
    if (!r) continue;
    // Collapse case/format duplicates of the same canonical address.
    const ck = r.email ?? `raw:${k}`;
    if (seen.has(ck)) continue;
    seen.add(k);
    seen.add(ck);
    all.push(r);
  }

  writeFileSync(path.join(outDir, "active.csv"), buildDeliverabilityCsv(all, "active"));
  writeFileSync(path.join(outDir, "inactive.csv"), buildDeliverabilityCsv(all, "inactive"));
  writeFileSync(path.join(outDir, "unknown.csv"), buildDeliverabilityCsv(all, "unknown"));
  writeFileSync(path.join(outDir, "all.csv"), buildDeliverabilityCsv(all, "all"));

  const count = (s: string) => all.filter((r) => r.status === s).length;
  const byReason: Record<string, number> = {};
  for (const r of all) byReason[r.reason] = (byReason[r.reason] ?? 0) + 1;
  const summary = {
    input: path.basename(inputPath),
    uniqueResults: all.length,
    active: count("active"),
    inactive: count("inactive"),
    unknown: count("unknown"),
    pending: run.pending.length,
    byReason,
    mailboxCheck: activeVerifier ? "reacher" : "disabled",
    finishedAt: new Date().toISOString(),
  };
  writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");

  console.log(
    `Active: ${summary.active} · Inactive: ${summary.inactive} · Unknown: ${summary.unknown}` +
      (summary.pending ? ` · Not yet checked: ${summary.pending} (re-run to resume)` : "")
  );
  console.log(`Wrote results to ${outDir}`);
  if (summary.pending) process.exitCode = 3;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
