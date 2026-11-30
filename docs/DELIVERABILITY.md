# Active vs Inactive Email Verification

This module sorts a list of addresses into **active**, **inactive** and **unknown**. It runs before
any LLM step and is deterministic, so the LLM only sees addresses worth processing.

An LLM cannot know whether a mailbox exists. Only the recipient's mail server can answer that, and this
module asks it.

---

## 1. What each status means

| Status | Meaning | What to do |
|---|---|---|
| `active` | The domain accepts mail **and** its mail server confirmed this mailbox exists at check time. | Keep. |
| `inactive` | Mail to this address will bounce. | Drop. |
| `unknown` | The server would not or could not give a definite answer. | Your choice: keep, drop, or re-check later. |

Every result carries a `reason` code. Route on the reason when you need finer control.

| Reason | Status | Cause |
|---|---|---|
| `MAILBOX_CONFIRMED` | active | SMTP server accepted the recipient |
| `INVALID_SYNTAX` | inactive | Not a valid address |
| `DISPOSABLE_DOMAIN` | inactive | Burner provider (mailinator, yopmail, …) |
| `DOMAIN_NOT_FOUND` | inactive | Domain does not exist (NXDOMAIN) |
| `NO_MAIL_SERVER` | inactive | Domain has no MX, A or AAAA record |
| `NULL_MX` | inactive | Domain publishes "accepts no mail" (RFC 7505) |
| `MAILBOX_NOT_FOUND` | inactive | Mail server rejected the recipient (e.g. `550 user unknown`) |
| `MAILBOX_DISABLED` | inactive | Mailbox disabled |
| `CATCH_ALL_DOMAIN` | unknown | Server accepts every address, so this one can't be confirmed |
| `MAILBOX_FULL` | unknown | Mailbox is full |
| `DNS_TEMPORARY_FAILURE` | unknown | DNS timeout or SERVFAIL. **Retry later** |
| `SMTP_UNREACHABLE` | unknown | Could not connect to the mail server. **Retry later** |
| `MAILBOX_CHECK_FAILED` | unknown | Verifier timed out or errored. **Retry later** |
| `MAILBOX_CHECK_DISABLED` | unknown | Domain accepts mail, but the mailbox check is not configured |

Guarantees (covered by `tests/deliverability.test.ts`):
- `active` is only returned when the mail server confirmed the mailbox. It is never inferred.
- A temporary failure is reported as `unknown` and never as `inactive`.
- Every address you send comes back exactly once, in `results` or in `pending`.

`active` means the server accepts this recipient. It does not mean a person reads the inbox. Engagement
(opens, replies) can only come from your sending platform.

---

## 2. Two levels: free domain check and mailbox check

| Level | Finds | Runs on | Cost |
|---|---|---|---|
| Domain (always on) | dead, typo and parked domains, null MX, disposable providers | Vercel or anywhere | free |
| Mailbox (optional) | whether each inbox exists | a server with **outbound port 25** open, running [Reacher](https://github.com/reacherhq/check-if-email-exists) (MIT) | free software plus a small VPS |

If the mailbox level is not configured, deliverable addresses come back as `unknown / MAILBOX_CHECK_DISABLED`.
Vercel, AWS, GCP and Azure block outbound port 25, so the mailbox check cannot run inside the Vercel
deployment. It runs on a separate VPS, and this app calls it over HTTPS.

---

## 3. HTTP API

### `GET /api/deliverability`
Capabilities: whether the mailbox check is enabled, the batch limit, whether a key is required, and the
reason → status table.

### `POST /api/deliverability`

```http
POST /api/deliverability
Content-Type: application/json
Authorization: Bearer <DELIVERABILITY_API_KEY>      # only when the key is configured (or x-api-key header)

{ "emails": ["alice@acme.com", "bob@gone.example"], "checkMailbox": true }
```

- At most **1000** emails per request, and at most 1 MB of body.
- `checkMailbox: false` forces domain-level only.
- Each request stops after about 20 s. Addresses it could not check are returned in `pending`.
  **Resubmit `pending`**; they are never dropped or guessed.

Response:

```json
{
  "results": [
    {
      "input": "alice@acme.com",
      "email": "alice@acme.com",
      "domain": "acme.com",
      "status": "active",
      "reason": "MAILBOX_CONFIRMED",
      "detail": "Mail server accepted the recipient",
      "mxHost": "aspmx.l.google.com",
      "isRoleAccount": false
    }
  ],
  "pending": [],
  "summary": {
    "received": 2, "checked": 2, "active": 1, "inactive": 1, "unknown": 0, "pending": 0,
    "duplicatesRemoved": 0, "byReason": { "MAILBOX_CONFIRMED": 1, "DOMAIN_NOT_FOUND": 1 },
    "mailboxCheck": "reacher", "durationMs": 2410
  }
}
```

| Status code | When |
|---|---|
| 200 | Batch processed (check `pending`) |
| 400 | Body is not `{ emails: string[] }`, empty list, or bad `checkMailbox` |
| 401 | `DELIVERABILITY_API_KEY` is set and the key is missing or wrong |
| 413 | More than 1000 emails, or body over 1 MB |
| 500 | Unexpected failure. Retry the batch |

### Integration loop (any language)

```ts
async function verifyAll(emails: string[], baseUrl: string, apiKey: string) {
  const results = [];
  let queue = [...emails];
  while (queue.length) {
    const batch = queue.slice(0, 50);              // ~50 with mailbox checks; up to 1000 for domain-only
    const res = await fetch(`${baseUrl}/api/deliverability`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ emails: batch }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.json()).error}`);
    const data = await res.json();
    results.push(...data.results);
    queue = [...data.pending, ...queue.slice(batch.length)];   // re-queue unfinished work
  }
  return {
    active:   results.filter((r) => r.status === "active"),
    inactive: results.filter((r) => r.status === "inactive"),
    unknown:  results.filter((r) => r.status === "unknown"),
  };
}
```

Send only `active` (and optionally `unknown`) addresses on to the LLM step.

---

## 4. Bulk CLI (recommended for 50k+ lists)

For large lists, run the CLI on any machine. The VPS that runs Reacher is a good choice. The CLI has no
serverless time limit, and it resumes after interruption.

```bash
pnpm verify:deliverability leads.csv --out ./out
# with mailbox checks configured from a .env file:
node --env-file=.env --import tsx scripts/verify-deliverability.ts leads.csv --out ./out
```

Options: `--domain-only`, `--concurrency <1-50>`, `--retry-unknown` (re-checks only transient unknowns).

If many results come back `DNS_TEMPORARY_FAILURE`, your local or router DNS is refusing queries. Re-run with public
resolvers: `DNS_SERVERS=1.1.1.1,8.8.8.8 pnpm verify:deliverability leads.csv --out ./out --retry-unknown`.

Outputs in `--out`: `active.csv`, `inactive.csv`, `unknown.csv`, `all.csv`, `summary.json`,
`checkpoint.jsonl`. Every result is appended to `checkpoint.jsonl` as soon as it completes. Ctrl+C,
then re-running the same command, continues where it stopped. The CLI exits with code `3` if addresses
are still pending.

Input can be TXT, CSV or TSV. Only cells containing `@` are treated as addresses.

**Time expectations:** the domain level takes seconds to minutes for 50k addresses, because it runs one
DNS lookup per unique domain. Mailbox checks are limited by how politely you probe. At 60 checks per
minute, 50k addresses take about 14 hours. Raising the rate risks your VPS IP being blocklisted.

---

## 5. Setting up the mailbox check (Reacher on a VPS)

1. Get a VPS that **allows outbound port 25**. Many providers block it by default and open it on
   request; check your provider's current policy. Set reverse DNS (PTR) for the IP to a hostname you own.
2. Run Reacher with a shared secret:

   ```bash
   docker run -d --restart unless-stopped -p 8080:8080 \
     -e RCH__HTTP_HOST=0.0.0.0 \
     -e RCH__HEADER_SECRET='<long-random-secret>' \
     -e RCH__HELLO_NAME='verify.yourdomain.com' \
     -e RCH__FROM_EMAIL='verify@yourdomain.com' \
     -e RCH__THROTTLE__MAX_REQUESTS_PER_MINUTE=60 \
     -e RCH__THROTTLE__MAX_REQUESTS_PER_DAY=10000 \
     reacherhq/backend:latest
   ```

   Variable names follow the Reacher 0.11 configuration docs (`docs.reacher.email`). Confirm them
   against the version you deploy.
3. Put HTTPS in front of it (for example with Caddy), or restrict port 8080 to your app's egress or a
   private network. **Never expose Reacher without `RCH__HEADER_SECRET`.** An open verifier will be
   abused and get your IP blocklisted.
4. Set these in the app (Vercel → Project → Settings → Environment Variables):

   | Variable | Example | Notes |
   |---|---|---|
   | `REACHER_URL` | `https://verify.yourdomain.com` | Enables the mailbox level |
   | `REACHER_SECRET` | same as `RCH__HEADER_SECRET` | Sent as `x-reacher-secret` |
   | `REACHER_ENDPOINT` | `/v1/check_email` | Default; use `/v0/check_email` for older Reacher versions |
   | `REACHER_TIMEOUT_MS` | `45000` | Per-address timeout |
   | `REACHER_CONCURRENCY` | `5` | Parallel checks per request (1–50) |
   | `REACHER_FROM_EMAIL`, `REACHER_HELLO_NAME` | | Optional per-request overrides |
   | `DELIVERABILITY_API_KEY` | long random string | **Set this in production.** Otherwise anyone can use your verifier through this app |

### Known limits (true for every verification tool)
- **Yahoo / AOL** and **catch-all corporate domains** accept every address at the SMTP stage, so they come
  back `unknown`.
- Results are a snapshot in time. Re-verify lists older than about 30 days.
- Greylisting servers return a temporary error first. Re-check those with `--retry-unknown` later.

---

## 6. Privacy

Cleaning (Step 1) runs in the browser. The active/inactive check sends addresses to this app's server
and, if configured, to your Reacher server. Neither logs addresses, and neither stores them except in the
CLI's local checkpoint file, which you control. Make sure the client is covered for processing the list,
for example under GDPR lawful-basis rules.
