import assert from "node:assert/strict";
import test from "node:test";
import {
  checkDomain,
  checkDomainCached,
  DomainVerdictCache,
  type DnsResolver,
  type MxRecordLike,
} from "../src/lib/deliverability/domain";
import {
  createReacherVerifier,
  mailboxConfigFromEnv,
  mapReacherOutput,
  type MailboxVerdict,
  type MailboxVerifier,
  type ReacherCheckOutput,
} from "../src/lib/deliverability/mailbox";
import { verifyEmails } from "../src/lib/deliverability/verify";
import { buildDeliverabilityCsv, buildDeliverabilityTxt } from "../src/lib/deliverability/export";
import { statusForReason } from "../src/lib/deliverability/types";
import { GET as getDeliverability, POST as postDeliverability } from "../src/app/api/deliverability/route";

// ─── Fakes ──────────────────────────────────────────────────────────────────

type Answer<T> = T | { error: string };
interface DnsScript {
  mx?: Answer<MxRecordLike[]>;
  a?: Answer<string[]>;
  aaaa?: Answer<string[]>;
}

function dnsError(code: string): Error {
  return Object.assign(new Error(`queryX ${code}`), { code });
}

function fakeResolver(table: Record<string, DnsScript>, calls: string[] = []): DnsResolver {
  const answer = async <T>(domain: string, kind: keyof DnsScript, fallback: Answer<T>): Promise<T> => {
    calls.push(`${kind}:${domain}`);
    const script = table[domain];
    const a = (script ? (script[kind] ?? { error: "ENODATA" }) : fallback) as Answer<T>;
    if (a && typeof a === "object" && "error" in a) throw dnsError(a.error);
    return a as T;
  };
  return {
    resolveMx: (d) => answer<MxRecordLike[]>(d, "mx", { error: "ENOTFOUND" }),
    resolve4: (d) => answer<string[]>(d, "a", { error: "ENOTFOUND" }),
    resolve6: (d) => answer<string[]>(d, "aaaa", { error: "ENOTFOUND" }),
  };
}

const MX_OK: DnsScript = { mx: [{ exchange: "mx1.example.net", priority: 10 }] };

function fakeVerifier(byEmail: Record<string, MailboxVerdict>, calls: string[] = []): MailboxVerifier {
  return {
    name: "reacher",
    async verify(email) {
      calls.push(email);
      return byEmail[email] ?? { kind: "inconclusive", reason: "MAILBOX_CHECK_FAILED", detail: "unscripted" };
    },
  };
}

const EXISTS: MailboxVerdict = { kind: "exists", detail: "ok" };
const NOT_FOUND: MailboxVerdict = { kind: "not_exists", reason: "MAILBOX_NOT_FOUND", detail: "550" };
const CATCH_ALL: MailboxVerdict = { kind: "inconclusive", reason: "CATCH_ALL_DOMAIN", detail: "catch-all" };

// ─── Domain check decision table ────────────────────────────────────────────

test("domain: MX present -> accepts_mail with lowest-priority host", async () => {
  const r = fakeResolver({
    "acme.com": { mx: [{ exchange: "b.acme.com.", priority: 20 }, { exchange: "A.acme.com", priority: 5 }] },
  });
  const v = await checkDomain("acme.com", r);
  assert.equal(v.kind, "accepts_mail");
  assert.equal(v.mxHost, "a.acme.com");
});

test("domain: null MX (RFC 7505) -> rejects_mail NULL_MX", async () => {
  for (const exchange of ["", "."]) {
    const v = await checkDomain("nomail.com", fakeResolver({ "nomail.com": { mx: [{ exchange, priority: 0 }] } }));
    assert.equal(v.kind, "rejects_mail");
    assert.equal(v.reason, "NULL_MX");
  }
});

test("domain: NXDOMAIN -> rejects_mail DOMAIN_NOT_FOUND", async () => {
  const v = await checkDomain("gone.com", fakeResolver({}));
  assert.equal(v.kind, "rejects_mail");
  assert.equal(v.reason, "DOMAIN_NOT_FOUND");
});

test("domain: no MX but A record -> accepts_mail IMPLICIT_MX", async () => {
  const v = await checkDomain("host.com", fakeResolver({ "host.com": { mx: { error: "ENODATA" }, a: ["192.0.2.1"] } }));
  assert.equal(v.kind, "accepts_mail");
  assert.equal(v.reason, "IMPLICIT_MX");
});

test("domain: no MX, no A/AAAA -> rejects_mail NO_MAIL_SERVER", async () => {
  const v = await checkDomain("parked.com", fakeResolver({ "parked.com": { mx: { error: "ENODATA" } } }));
  assert.equal(v.kind, "rejects_mail");
  assert.equal(v.reason, "NO_MAIL_SERVER");
});

test("domain: timeouts and SERVFAIL are unknown, never rejects_mail", async () => {
  for (const code of ["ETIMEOUT", "ESERVFAIL", "ECONNREFUSED", "EREFUSED", "EWEIRD"]) {
    const v = await checkDomain("slow.com", fakeResolver({ "slow.com": { mx: { error: code } } }));
    assert.equal(v.kind, "unknown", code);
    assert.equal(v.reason, "DNS_TEMPORARY_FAILURE");
  }
  // Temporary failure during the A/AAAA fallback is also unknown.
  const v = await checkDomain("half.com", fakeResolver({ "half.com": { mx: { error: "ENODATA" }, a: { error: "ETIMEOUT" } } }));
  assert.equal(v.kind, "unknown");
});

test("domain cache: definitive verdicts cached, temporary failures retried", async () => {
  const calls: string[] = [];
  const r = fakeResolver({ "ok.com": MX_OK, "slow.com": { mx: { error: "ETIMEOUT" } } }, calls);
  const cache = new DomainVerdictCache();
  await checkDomainCached("ok.com", r, cache);
  await checkDomainCached("ok.com", r, cache);
  await checkDomainCached("slow.com", r, cache);
  await checkDomainCached("slow.com", r, cache);
  assert.equal(calls.filter((c) => c === "mx:ok.com").length, 1);
  assert.equal(calls.filter((c) => c === "mx:slow.com").length, 2);
});

test("domain cache: entries expire after TTL", async () => {
  let t = 0;
  const calls: string[] = [];
  const cache = new DomainVerdictCache({ acceptTtlMs: 100, now: () => t });
  const r = fakeResolver({ "ok.com": MX_OK }, calls);
  await checkDomainCached("ok.com", r, cache);
  t = 150;
  await checkDomainCached("ok.com", r, cache);
  assert.equal(calls.filter((c) => c === "mx:ok.com").length, 2);
});

// ─── Reacher mapping ────────────────────────────────────────────────────────

function reacher(smtp: Partial<ReacherCheckOutput["smtp"]> | { type: string; message: string }, is_reachable = "unknown"): ReacherCheckOutput {
  const base = { can_connect_smtp: true, has_full_inbox: false, is_catch_all: false, is_deliverable: false, is_disabled: false };
  const s = "type" in smtp ? smtp : { ...base, ...smtp };
  return { is_reachable, smtp: s as ReacherCheckOutput["smtp"] };
}

test("reacher mapping covers every SMTP outcome", () => {
  assert.equal(mapReacherOutput(reacher({ is_deliverable: true }, "safe")).kind, "exists");
  // Role accounts are "risky" in Reacher but still deliverable mailboxes.
  assert.equal(mapReacherOutput(reacher({ is_deliverable: true }, "risky")).kind, "exists");

  const cases: Array<[ReacherCheckOutput, string]> = [
    [reacher({}, "invalid"), "MAILBOX_NOT_FOUND"],
    [reacher({ is_disabled: true }, "invalid"), "MAILBOX_DISABLED"],
    [reacher({ is_catch_all: true, is_deliverable: true }, "risky"), "CATCH_ALL_DOMAIN"],
    [reacher({ has_full_inbox: true }, "risky"), "MAILBOX_FULL"],
    [reacher({ can_connect_smtp: false }, "unknown"), "SMTP_UNREACHABLE"],
    [reacher({}, "unknown"), "MAILBOX_CHECK_FAILED"],
    [reacher({ type: "SmtpError", message: "timeout" }), "MAILBOX_CHECK_FAILED"],
  ];
  for (const [out, expected] of cases) {
    const v = mapReacherOutput(out);
    assert.notEqual(v.kind, "exists");
    assert.equal((v as { reason: string }).reason, expected);
  }
});

test("reacher adapter: sends secret + body, maps HTTP failures to inconclusive", async () => {
  const captured: Array<{ url: string; headers: Record<string, string>; body: Record<string, string> }> = [];
  const okFetch = (async (url: string, init: RequestInit) => {
    captured.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify(reacher({ is_deliverable: true }, "safe")), { status: 200 });
  }) as unknown as typeof fetch;

  const v = createReacherVerifier({ baseUrl: "http://vps:8080/", secret: "s3cret", fromEmail: "probe@acme.io", fetchImpl: okFetch });
  assert.equal((await v.verify("a@b.com")).kind, "exists");
  assert.equal(captured.length, 1);
  const s = captured[0];
  assert.equal(s.url, "http://vps:8080/v1/check_email");
  assert.equal(s.headers["x-reacher-secret"], "s3cret");
  assert.deepEqual(s.body, { to_email: "a@b.com", from_email: "probe@acme.io" });

  const status = (code: number) =>
    createReacherVerifier({ baseUrl: "http://vps", fetchImpl: (async () => new Response("x", { status: code })) as unknown as typeof fetch });
  for (const code of [401, 429, 500]) {
    const r = await status(code).verify("a@b.com");
    assert.equal(r.kind, "inconclusive");
  }

  const down = createReacherVerifier({
    baseUrl: "http://vps",
    fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch,
  });
  assert.equal((await down.verify("a@b.com")).kind, "inconclusive");
});

test("reacher adapter: per-check timeout is inconclusive; caller abort propagates", async () => {
  const hang = (async (_u: string, init: RequestInit) =>
    new Promise<Response>((_res, rej) => {
      init.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })));
    })) as unknown as typeof fetch;

  const v = createReacherVerifier({ baseUrl: "http://vps", timeoutMs: 20, fetchImpl: hang });
  const r = await v.verify("a@b.com");
  assert.equal(r.kind, "inconclusive");

  const ctrl = new AbortController();
  const slow = createReacherVerifier({ baseUrl: "http://vps", timeoutMs: 10_000, fetchImpl: hang });
  const p = slow.verify("a@b.com", ctrl.signal);
  ctrl.abort();
  await assert.rejects(p);
});

test("env wiring: verifier only when REACHER_URL is set", () => {
  assert.equal(mailboxConfigFromEnv({}).verifier, null);
  const cfg = mailboxConfigFromEnv({ REACHER_URL: "http://vps:8080", REACHER_CONCURRENCY: "999" });
  assert.ok(cfg.verifier);
  assert.equal(cfg.concurrency, 50);
});

// ─── Pipeline ───────────────────────────────────────────────────────────────

test("pipeline: separates active, inactive and unknown correctly", async () => {
  const resolver = fakeResolver({
    "live.com.pk": MX_OK,
    "catchall.io": MX_OK,
    "nullmx.org": { mx: [{ exchange: ".", priority: 0 }] },
    "flaky.net": { mx: { error: "ETIMEOUT" } },
  });
  const verifier = fakeVerifier({
    "alice@live.com.pk": EXISTS,
    "ghost@live.com.pk": NOT_FOUND,
    "a@catchall.io": CATCH_ALL,
  });

  const out = await verifyEmails(
    [
      "alice@live.com.pk",
      "ghost@live.com.pk",
      "a@catchall.io",
      "bob@nullmx.org",
      "carol@flaky.net",
      "dave@doesnotexist-xyz.com",
      "temp@mailinator.com",
      "not-an-email",
      "  ",
    ],
    { resolver, verifier, cache: new DomainVerdictCache() }
  );

  const by = Object.fromEntries(out.results.map((r) => [r.input, `${r.status}:${r.reason}`]));
  assert.deepEqual(by, {
    "alice@live.com.pk": "active:MAILBOX_CONFIRMED",
    "ghost@live.com.pk": "inactive:MAILBOX_NOT_FOUND",
    "a@catchall.io": "unknown:CATCH_ALL_DOMAIN",
    "bob@nullmx.org": "inactive:NULL_MX",
    "carol@flaky.net": "unknown:DNS_TEMPORARY_FAILURE",
    "dave@doesnotexist-xyz.com": "inactive:DOMAIN_NOT_FOUND",
    "temp@mailinator.com": "inactive:DISPOSABLE_DOMAIN",
    "not-an-email": "inactive:INVALID_SYNTAX",
  });
  assert.equal(out.summary.active, 1);
  assert.equal(out.summary.inactive, 5);
  assert.equal(out.summary.unknown, 2);
  assert.equal(out.summary.received, 8);
  assert.equal(out.pending.length, 0);
  // Input order preserved.
  assert.deepEqual(out.results.map((r) => r.input), Object.keys(by));
});

test("pipeline: without a verifier nothing is reported active", async () => {
  const out = await verifyEmails(["x@ok.com", "y@gone.com"], {
    resolver: fakeResolver({ "ok.com": MX_OK }),
    cache: new DomainVerdictCache(),
  });
  assert.equal(out.summary.active, 0);
  assert.equal(out.summary.mailboxCheck, "disabled");
  assert.equal(out.results[0].reason, "MAILBOX_CHECK_DISABLED");
  assert.equal(out.results[0].status, "unknown");
  assert.equal(out.results[1].status, "inactive");
});

test("pipeline: dedupes case-insensitively and checks each domain once", async () => {
  const dnsCalls: string[] = [];
  const out = await verifyEmails(["A@Ok.com", "a@ok.com", "b@ok.com", "<a@ok.com>"], {
    resolver: fakeResolver({ "ok.com": MX_OK }, dnsCalls),
    cache: new DomainVerdictCache(),
  });
  assert.equal(out.summary.received, 2);
  assert.equal(out.summary.duplicatesRemoved, 2);
  assert.equal(dnsCalls.filter((c) => c.startsWith("mx:")).length, 1);
  assert.equal(out.results[0].email, "a@ok.com");
});

test("pipeline: catch-all domain is probed once, not per address", async () => {
  const calls: string[] = [];
  const verifier = fakeVerifier({ "a@ca.com": CATCH_ALL, "b@ca.com": CATCH_ALL, "c@ca.com": CATCH_ALL }, calls);
  const out = await verifyEmails(["a@ca.com", "b@ca.com", "c@ca.com"], {
    resolver: fakeResolver({ "ca.com": MX_OK }),
    verifier,
    mailboxConcurrency: 1,
    cache: new DomainVerdictCache(),
  });
  assert.equal(calls.length, 1);
  assert.ok(out.results.every((r) => r.reason === "CATCH_ALL_DOMAIN"));
});

test("pipeline: verifier throwing is unknown, not inactive", async () => {
  const verifier: MailboxVerifier = { name: "reacher", verify: async () => { throw new Error("boom"); } };
  const out = await verifyEmails(["x@ok.com"], { resolver: fakeResolver({ "ok.com": MX_OK }), verifier, cache: new DomainVerdictCache() });
  assert.equal(out.results[0].status, "unknown");
  assert.equal(out.results[0].reason, "MAILBOX_CHECK_FAILED");
});

test("pipeline: time budget exhaustion returns pending, never drops or guesses", async () => {
  const slowVerifier: MailboxVerifier = {
    name: "reacher",
    verify: (_email, signal) =>
      new Promise<MailboxVerdict>((resolve, reject) => {
        const t = setTimeout(() => resolve(EXISTS), 200);
        signal?.addEventListener("abort", () => {
          clearTimeout(t);
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      }),
  };
  const emails = Array.from({ length: 6 }, (_, i) => `u${i}@ok.com`);
  const out = await verifyEmails([...emails, "bad"], {
    resolver: fakeResolver({ "ok.com": MX_OK }),
    verifier: slowVerifier,
    mailboxConcurrency: 2,
    deadlineAt: Date.now() + 30,
    cache: new DomainVerdictCache(),
  });
  assert.equal(out.summary.active, 0);
  assert.equal(out.pending.length, 6);
  assert.deepEqual(out.pending, emails);
  assert.equal(out.results.length, 1); // "bad" was finalized before the budget mattered
  assert.equal(out.summary.received, out.summary.checked + out.summary.pending);
});

test("pipeline invariant (randomized): every input accounted for; active only from verifier 'exists'", async () => {
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

  const domainScripts: DnsScript[] = [
    MX_OK,
    { mx: [{ exchange: ".", priority: 0 }] },
    { mx: { error: "ENOTFOUND" } },
    { mx: { error: "ETIMEOUT" } },
    { mx: { error: "ENODATA" }, a: ["192.0.2.1"] },
    { mx: { error: "ENODATA" } },
  ];
  const verdicts: MailboxVerdict[] = [EXISTS, NOT_FOUND, CATCH_ALL, { kind: "inconclusive", reason: "MAILBOX_FULL", detail: "" }];

  for (let round = 0; round < 25; round++) {
    const table: Record<string, DnsScript> = {};
    const scripted: Record<string, MailboxVerdict> = {};
    const inputs: string[] = [];
    for (let d = 0; d < 6; d++) table[`d${d}.com`] = pick(domainScripts);
    for (let i = 0; i < 40; i++) {
      const r = rand();
      if (r < 0.1) inputs.push(pick(["", "nope", "a@@b.com", "x@mailinator.com"]));
      else {
        const email = `user${Math.floor(rand() * 30)}@d${Math.floor(rand() * 6)}.com`;
        inputs.push(rand() < 0.2 ? email.toUpperCase() : email);
        scripted[email] ??= pick(verdicts);
      }
    }

    const exists = new Set(Object.entries(scripted).filter(([, v]) => v.kind === "exists").map(([e]) => e));
    const out = await verifyEmails(inputs, {
      resolver: fakeResolver(table),
      verifier: fakeVerifier(scripted),
      cache: new DomainVerdictCache(),
    });

    const uniqueNonEmpty = out.summary.received;
    assert.equal(out.results.length + out.pending.length, uniqueNonEmpty);
    assert.equal(out.summary.active + out.summary.inactive + out.summary.unknown, out.results.length);
    const nonEmpty = inputs.filter((s) => s.trim()).length;
    assert.equal(uniqueNonEmpty + out.summary.duplicatesRemoved, nonEmpty);

    for (const r of out.results) {
      assert.equal(r.status, statusForReason(r.reason));
      if (r.status === "active") {
        assert.ok(r.email && exists.has(r.email), `active without verifier confirmation: ${r.email}`);
        const script = table[r.domain as string];
        assert.ok(script === MX_OK || (script.a && !("error" in script.a)), "active on a dead domain");
      }
    }
  }
});

// ─── Exports ────────────────────────────────────────────────────────────────

test("exports: CSV/TXT split by status with escaping", async () => {
  const out = await verifyEmails(["x@ok.com", "y@gone.com", 'bad,"value'], {
    resolver: fakeResolver({ "ok.com": MX_OK }),
    verifier: fakeVerifier({ "x@ok.com": EXISTS }),
    cache: new DomainVerdictCache(),
  });
  const activeCsv = buildDeliverabilityCsv(out.results, "active").trim().split("\r\n");
  assert.equal(activeCsv.length, 2);
  assert.ok(activeCsv[0].startsWith("email,input,status,reason"));
  assert.ok(activeCsv[1].startsWith("x@ok.com,x@ok.com,active,MAILBOX_CONFIRMED"));

  const inactiveCsv = buildDeliverabilityCsv(out.results, "inactive");
  assert.ok(inactiveCsv.includes('"bad,""value"'));
  assert.equal(buildDeliverabilityTxt(out.results, "inactive"), 'y@gone.com\nbad,"value\n');
  assert.equal(buildDeliverabilityTxt(out.results, "unknown"), "");
});

// ─── HTTP route ─────────────────────────────────────────────────────────────

function post(body: unknown, headers: Record<string, string> = {}) {
  return postDeliverability(
    new Request("http://localhost:3000/api/deliverability", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

test("API: GET /api/deliverability reports capabilities", async () => {
  const prev = process.env.REACHER_URL;
  delete process.env.REACHER_URL;
  try {
    const res = await getDeliverability();
    const data = (await res.json()) as { mailboxCheck: string; maxEmailsPerRequest: number; reasons: Record<string, { status: string }> };
    assert.equal(data.mailboxCheck, "disabled");
    assert.equal(data.maxEmailsPerRequest, 1000);
    assert.equal(data.reasons.NULL_MX.status, "inactive");
    assert.equal(data.reasons.CATCH_ALL_DOMAIN.status, "unknown");
  } finally {
    if (prev !== undefined) process.env.REACHER_URL = prev;
  }
});

test("API: POST /api/deliverability validates input", async () => {
  assert.equal((await post("not json")).status, 400);
  assert.equal((await post({ emails: "a@b.com" })).status, 400);
  assert.equal((await post({ emails: [1, 2] })).status, 400);
  assert.equal((await post({ emails: [] })).status, 400);
  assert.equal((await post({ emails: ["a@b.com"], checkMailbox: "yes" })).status, 400);
  assert.equal((await post({ emails: Array.from({ length: 1001 }, (_, i) => `u${i}@x.com`) })).status, 413);
});

test("API: POST /api/deliverability classifies syntax/disposable without network", async () => {
  const res = await post({ emails: ["not-an-email", "temp@mailinator.com"] });
  assert.equal(res.status, 200);
  const data = (await res.json()) as { results: Array<{ status: string; reason: string }>; summary: { inactive: number } };
  assert.equal(data.summary.inactive, 2);
  assert.deepEqual(data.results.map((r) => r.reason), ["INVALID_SYNTAX", "DISPOSABLE_DOMAIN"]);
});

test("API: POST /api/deliverability enforces DELIVERABILITY_API_KEY when set", async () => {
  process.env.DELIVERABILITY_API_KEY = "k-123";
  try {
    assert.equal((await post({ emails: ["nope"] })).status, 401);
    assert.equal((await post({ emails: ["nope"] }, { Authorization: "Bearer wrong" })).status, 401);
    assert.equal((await post({ emails: ["nope"] }, { Authorization: "Bearer k-123" })).status, 200);
    assert.equal((await post({ emails: ["nope"] }, { "x-api-key": "k-123" })).status, 200);
  } finally {
    delete process.env.DELIVERABILITY_API_KEY;
  }
});

// ─── Input hygiene & DNS config ─────────────────────────────────────────────

test("pipeline: trailing encoding debris is stripped; inner junk is not silently altered", async () => {
  const out = await verifyEmails(
    [
      "jane@yahoo.com\u00c3\u00af\u00c2\u00bf\u00c2\u00bd", // double-mojibake of U+FFFD (seen in real exports)
      "joe@yahoo.com\u00ef\u00bf\u00bd", // single mojibake
      "amy@yahoo.com\ufffd",
      "\ufeffbob@yahoo.com\u00a0",
      "jo\ufffdhn@yahoo.com", // junk inside the local part stays invalid
    ],
    { resolver: fakeResolver({ "yahoo.com": MX_OK }), cache: new DomainVerdictCache() }
  );
  const emails = out.results.map((r) => [r.email, r.reason]);
  assert.deepEqual(emails, [
    ["jane@yahoo.com", "MAILBOX_CHECK_DISABLED"],
    ["joe@yahoo.com", "MAILBOX_CHECK_DISABLED"],
    ["amy@yahoo.com", "MAILBOX_CHECK_DISABLED"],
    ["bob@yahoo.com", "MAILBOX_CHECK_DISABLED"],
    [null, "INVALID_SYNTAX"],
  ]);
});

test("dns: DNS_SERVERS parsing keeps only IP-like entries", async () => {
  const { parseDnsServers } = await import("../src/lib/deliverability/domain");
  assert.deepEqual(parseDnsServers(undefined), []);
  assert.deepEqual(parseDnsServers("1.1.1.1, 8.8.8.8"), ["1.1.1.1", "8.8.8.8"]);
  assert.deepEqual(parseDnsServers("2606:4700::1111 evil.example"), ["2606:4700::1111"]);
});
