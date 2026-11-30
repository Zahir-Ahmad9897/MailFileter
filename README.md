# MailFilter Studio Next (v3.0.0)

[![Next.js](https://img.shields.io/badge/Next.js-16.2.6-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.0.0-61dafb?style=for-the-badge&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict_Zero_Any-3178c6?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![pnpm](https://img.shields.io/badge/pnpm-12.11.2-f69220?style=for-the-badge&logo=pnpm)](https://pnpm.io/)
[![Vercel Ready](https://img.shields.io/badge/Vercel-Optimized-000000?style=for-the-badge&logo=vercel)](https://vercel.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

An enterprise-grade, deterministic email hygiene, domain segmentation, and high-throughput lead processing workbench. Built with **Next.js 16 (App Router)**, **React 19**, **Turbopack**, and strict **TypeScript**.

Features an editorial drafting-paper design system (`#F5F2EB` and `#111215`), instant 1-Click Quick Clean, and a full-featured Studio Workbench capable of processing 100 MB–1 GB+ lead lists entirely in your browser with zero data leakage.

---

## ⚡ What Makes MailFilter Studio Next Different?

| Feature | MailFilter Studio Next | Traditional SaaS Scrubbers |
|---|---|---|
| **Privacy & Security** | **100% Client-Side Engine**: Data never leaves your machine | Uploads sensitive lead databases to third-party cloud servers |
| **Speed & Throughput** | **50,000+ emails/sec** via dedicated Web Workers | Limited by network round-trips and API rate quotas |
| **Universal Formats** | Reads **PDF, DOCX, XLSX, ODS, RTF, CSV, TXT, JSON, XML, HTML** | Strictly CSV / TXT only |
| **Priority Routing** | **P0 Custom** down to **P8 Privacy** deterministic rule cascade | Flat or rudimentary provider buckets |
| **MX Verification** | Built-in Node.js `dns/promises` batch lookup with TTL cache | Paid add-on credits |
| **Big Data Handling** | **Virtualized 60 FPS table** effortlessly handling 250,000+ rows | Freezes the browser DOM beyond 5,000 rows |
| **Compression** | Zero-dependency pure-TypeScript **Deflate PKZIP** bundle exporter | Uncompressed or server-dependent |

---

## 🚀 Key Features

### 1. Universal Document Ingestion
Extracts clean emails and contact lists from any file format without third-party converters:
- **Plaintext & Structured**: `.txt`, `.csv`, `.tsv`, `.log`, `.json`, `.xml`, `.html`
- **Office Documents**: `.docx`, `.doc`, `.xlsx`, `.xls`, `.ods`, `.odt`, `.rtf`
- **Portable Documents**: `.pdf` (direct stream parsing & string extraction)
- **Large Drag & Drop Zone**: Interactive drop zone with visual indicators and file size telemetry.

### 2. Deterministic Domain Routing Cascade (P0 → P8)
Every valid email address is deterministically routed through an ordered precedence pipeline:
- **`P0` Custom User Rules**: User-defined VIP target accounts (e.g. `linear.app, stripe.com`) and regional ccTLDs (e.g. `*.pk, *.ae, *.sa`) with JSON import/export.
- **`P1` Gmail & Googlemail**: `gmail.com`, `googlemail.com`.
- **`P2` Yahoo Mail Network**: `yahoo.*`, `ymail.com`, `rocketmail.com`.
- **`P3` Microsoft Consumer**: `outlook.*`, `hotmail.*`, `live.*`, `msn.com`, `passport.com`.
- **`P4` Apple Ecosystem**: `icloud.com`, `me.com`, `mac.com`.
- **`P5` AOL / AIM / Verizon**: `aol.com`, `aim.com`, `verizon.net`.
- **`P6` Corporate & Custom B2B**: Verified enterprise domains isolated from consumer webmail.
- **`P7` Institutional & Public Sector**: `.edu`, `.gov`, `.mil`, `.ac.uk`, `.org`, and national academic roots.
- **`P8` Privacy & Secondary Webmail**: `proton.me`, `protonmail.com`, `zoho.com`, `gmx.com`, `fastmail.com`, `tutanota.com`.

### 3. Disposable Domain & Role-Based Inbox Hygiene
- **Burner / Disposable Filter**: Fast lookup against 60+ known temporary email providers (`mailinator.com`, `tempmail.com`, `10minutemail.com`, `guerrillamail.com`, `yopmail.com`, etc.) rejecting invalid leads before you spend deliverability reputation.
- **Role Account Tagging**: Identifies non-personal departmental inboxes (`admin@`, `support@`, `info@`, `sales@`, `billing@`, `noreply@`, `abuse@`) and flags them with a distinct `ROLE` badge.
- **Live Corporate MX Verification**: Batch DNS MX lookup via `/api/verify-mx` (shares rules and cache with the deliverability module; temporary DNS failures are reported as `unknown`, not dead).

### 3b. Active vs Inactive Verification
- Sorts addresses into **active** (mail server confirmed the mailbox), **inactive** (will bounce) and **unknown** (catch-all, temporary failure), each with a reason code.
- Free domain level everywhere (NXDOMAIN, no mail server, null MX, disposable). The optional mailbox level uses a self-hosted [Reacher](https://github.com/reacherhq/check-if-email-exists) server on a VPS with port 25.
- Available as **Step 2** in Quick Clean, as `POST /api/deliverability` for workflow integration, and as a resumable bulk CLI (`pnpm verify:deliverability`) for 50k+ lists.
- Setup and full contract: [docs/DELIVERABILITY.md](docs/DELIVERABILITY.md).

### 4. Streaming Chunked Worker (100 MB–1 GB+ Support)
- Reads files larger than `3.8 MB` with `ReadableStream` & `TextDecoderStream` in line-aligned chunks, keeping memory flat.
- Dispatches execution to `turbo.worker.ts` with real-time throughput telemetry (tokens/sec, bytes processed, progress percentage).
- Includes an instant **Cancel / Abort** controller that cleans up memory and resets the worker gracefully.

### 5. High-Performance Virtualized Audit Table
- Zero-dependency windowed virtual scrolling container (fixed 40px row height, 15-row overscan buffer).
- Smooth 60 FPS scrolling through 250,000+ records.
- **Advanced Query Filtering Syntax**:
  - `admin` — Free-text search across email, domain, local-part, or rule
  - `-domain:gmail.com` — Negative domain exclusions
  - `rule:P6` or `rule:P0` — Filter by bucket or matched rule
  - `role:true` — Filter by role-based addresses
  - `mx:valid` / `mx:invalid` — Filter by DNS MX resolution status
  - One-click copy email button per row.

### 6. Universal Multi-Format & Deflate-Compressed Exports
- **Clean Emails (Step 2)**:
  - `.CSV` (comma-separated with bucket ID, priority, matched rule, role flag, and MX status)
  - `.TSV` (tab-separated format for Google Sheets / Excel / databases)
  - `.TXT` (newline-delimited clean email addresses)
  - `.JSON` (structured record array with full metadata)
  - `.XML` (standard well-formed XML elements `<mailfilter><record>...</record></mailfilter>`)
  - `.HTML` (standalone styled web table report ready to view, print, or save as PDF)
- **Rejected Emails**:
  - `.CSV` (with line number, raw token, reason code, and detail)
  - `.TSV` (tab-delimited error log)
  - `.TXT` (raw invalid tokens)
  - `.JSON` (full rejection audit payload)
  - `.XML` (structured XML rejection error report)
  - `.HTML` (standalone styled web error table)
- **Master ZIP Archive**:
  - Pure-TypeScript PKZIP generator using native browser and Node `CompressionStream("deflate-raw")` (`method = 8`), shrinking ZIP archives by 70–80% with zero external npm dependencies. Contains all CSV, TSV, TXT, JSON, XML, HTML, and MANIFEST files.

---

## 🛠 Tech Stack

- **Framework**: [Next.js 16 (App Router)](https://nextjs.org/)
- **UI Library**: [React 19](https://react.dev/)
- **Language**: [TypeScript (Strict Mode, 0 `any`)](https://www.typescriptlang.org/)
- **Package Manager**: [pnpm](https://pnpm.io/)
- **Bundler**: Turbopack (`--turbopack`)
- **Testing**: Node.js Native Test Runner (`--import tsx --test`)
- **Styling**: Vanilla CSS Variables & Design Tokens (zero Tailwind bloat)

---

## 📁 Project Structure

```
mailfilter-studio-next/
├── docs/                             # Architecture & deployment specifications
│   ├── ARCHITECTURE_AND_MODULARITY.md
│   ├── VERCEL_DEPLOYMENT_GUIDE.md
│   └── API_REFERENCE.md
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── export/route.ts      # Serverless ZIP/CSV/TXT export handler
│   │   │   ├── filter/route.ts      # Direct API segmentation with 4.2MB guard
│   │   │   ├── health/route.ts      # Engine health & version endpoint
│   │   │   ├── rules/route.ts       # Pipeline rules configuration
│   │   │   └── verify-mx/route.ts   # Node.js DNS MX batch verification with TTL cache
│   │   ├── workbench/page.tsx       # Studio Workbench (Advanced Telemetry & Auditing)
│   │   ├── globals.css              # Warm editorial design system & styling
│   │   ├── layout.tsx               # Root layout, navigation & masthead
│   │   └── page.tsx                 # 1-Click Quick Clean Landing Experience
│   ├── components/
│   │   ├── AuditInspector.tsx       # Virtualized 60 FPS table & query filter
│   │   ├── CustomP0Drawer.tsx       # Collapsible P0 custom rule management drawer
│   │   ├── DomainBucketCard.tsx     # Priority bucket summary card with MX trigger
│   │   ├── IntakeConsole.tsx        # File intake, live streaming progress & toggles
│   │   ├── PipelineCascade.tsx      # Visual P0→P8 priority waterfall
│   │   ├── SimpleCleaner.tsx        # Quick clean, drop zone & explicit exports
│   │   └── TelemetrySummary.tsx     # High-contrast metric telemetry display
│   ├── hooks/
│   │   └── useMailFilterEngine.ts   # Hybrid worker & serverless state orchestrator
│   ├── lib/
│   │   ├── engine.ts                # Main segmentation & deduplication pipeline
│   │   ├── exporters.ts             # PKZIP Deflate & CSV/TXT/JSON builders
│   │   ├── fileParser.ts            # Universal PDF, DOCX, XLSX document reader
│   │   ├── rules.ts                 # Domain classifications, regexes & constants
│   │   └── validator.ts             # RFC 5322 syntax hygiene & rejection codes
│   ├── types/
│   │   └── mailfilter.ts            # Core TypeScript domain models & interfaces
│   └── workers/
│       └── turbo.worker.ts          # Off-main-thread Web Worker with live streaming
├── tests/
│   ├── api.test.ts                  # Comprehensive API route endpoint tests
│   └── engine.test.ts               # Core rule engine & PKZIP unit tests
├── .gitignore                       # Clean Git configuration
├── .npmrc                           # Peer dependencies configuration
├── next.config.ts                   # Next.js security headers & CSP policy
├── package.json                     # Scripts & dependencies
├── tsconfig.json                    # Strict TypeScript compiler options
└── vercel.json                      # Vercel serverless deployment config
```

---

## 🚦 Getting Started

### Prerequisites

- **Node.js**: `>= 22.0.0`
- **pnpm**: `>= 10.0.0` (Recommended: `pnpm@12.x`)

### Installation

```bash
# Clone the repository
git clone https://github.com/Zahir-Ahmad9897/MailFileter.git
cd MailFileter

# Install dependencies using pnpm
pnpm install
```

### Development Server

Run the development server with Turbopack:

```bash
pnpm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Verification & Testing

MailFilter Studio Next maintains zero type errors and full API test coverage.

```bash
# Run strict TypeScript compiler verification (tsc --noEmit)
pnpm run typecheck

# Run unit and API test suite
pnpm test

# Create an optimized production build
pnpm run build
```

---

## 🌐 API Reference

### `POST /api/filter`
Direct serverless segmentation for files up to 4.2 MB.
- **Request Body (JSON)**: `{ text: string, fileName?: string, options?: FilterOptions }`
- **Request Body (Multipart)**: File form data with `file` field.
- **Response**: Full `SegmentationResult` payload. Returns `413 Payload Too Large` if file exceeds 4.2 MB.

### `POST /api/verify-mx`
Batch DNS MX verification using Node.js `node:dns/promises`.
- **Request Body**: `{ domains: string[] }` (Capped at 100 domains per request).
- **Response**: `{ results: [{ domain: string, hasMx: boolean, primaryExchange: string | null, status: "accepts_mail" | "rejects_mail" | "unknown", reason: string }] }`

### `GET` / `POST /api/deliverability`
Active / inactive / unknown classification for up to 1000 emails per request.
- **Request Body**: `{ emails: string[], checkMailbox?: boolean }`. Send `Authorization: Bearer <DELIVERABILITY_API_KEY>` when that key is configured.
- **Response**: `{ results: DeliverabilityResult[], pending: string[], summary }`. Resubmit `pending`.
- See [docs/DELIVERABILITY.md](docs/DELIVERABILITY.md).

### `POST /api/export`
Serverless export generator.
- **Request Body**: `{ format: "zip" | "csv" | "txt" | "rejected_csv" | "json", bucketId?: BucketId | "all", result: SegmentationResult }`
- **Response**: File download stream (e.g. `application/zip`, `text/csv`).

### `GET /api/rules`
Returns engine classification rules, version, and default bucket ordering.

### `GET /api/health`
Health check returning `{ status: "ok", engineVersion: "3.0.0", timestampIso: "..." }`.

---

## ☁️ Deploying to Vercel

MailFilter Studio Next is pre-configured for one-click deployment on [Vercel](https://vercel.com/).

### Option A: Import via GitHub (Recommended)
1. Push your repository to GitHub (`https://github.com/Zahir-Ahmad9897/MailFileter`).
2. Go to [Vercel Dashboard](https://vercel.com/new).
3. Import the `MailFileter` repository.
4. Vercel automatically detects **Next.js** and reads `vercel.json` and `.npmrc`.
5. Click **Deploy**.

### Option B: Deploy via Vercel CLI
```bash
# Install Vercel CLI globally
pnpm add -g vercel

# Deploy directly from terminal
vercel
```

---

## 🛡 Security & Privacy

- **Data handling**: Lists larger than 3.8 MB are processed in an in-browser Web Worker. Smaller lists are sent to `/api/filter`, and the active/inactive check sends addresses to `/api/deliverability` (and to your Reacher server, if configured). No route logs or stores addresses.
- **Deliverability API key**: Set `DELIVERABILITY_API_KEY` in production so third parties cannot use your verifier through the app.
- **Content-Security-Policy**: Configured in `next.config.ts` with strict frame protection (`DENY`), X-Content-Type-Options (`nosniff`), and origin boundaries.
- **Serverless Guard**: The `/api/filter` route handler enforces a 4.2 MB ceiling to prevent memory exhaustion and DoS attacks on serverless runtimes.

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
