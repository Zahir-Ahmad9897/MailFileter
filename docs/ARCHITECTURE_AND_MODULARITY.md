# Architecture & Modular Design

`mailfilter-studio-next` strictly separates pure domain logic, browser worker concurrency, Next.js HTTP Route Handlers, and React presentation components.

## Layer Breakdown

1. **`src/types/mailfilter.ts`**: Single source of truth for TypeScript domain models (`BucketId`, `PriorityCode`, `FilterOptions`, `SegmentationResult`, `TelemetryStats`).
2. **`src/lib/rules.ts`**: Pure deterministic `P1`–`P8` rule definitions and `classifyDomain()`. Notice that `P7` institutional suffixes (`.edu`, `.org`, `.gov`, `.ac.*`, `.edu.*`) are evaluated prior to `P6` corporate fallback so university and government domains never contaminate commercial B2B lists.
3. **`src/lib/validator.ts`**: Multi-format tokenizer (supports newline, CSV/TSV, semicolon, pipe, and `"Display Name" <email@domain.com>`) paired with RFC-inspired syntax validation and structured rejection codes (`MISSING_AT_SYMBOL`, `MULTIPLE_AT_SYMBOLS`, `CONSECUTIVE_DOTS`, `INVALID_TLD`, etc.).
4. **`src/lib/engine.ts`**: Stateless 5-stage pipeline using an `O(1)` canonical deduplication `Set` and an `O(1)` memoized domain classification `Map` so millions of rows sharing common domains evaluate each domain once.
5. **`src/lib/exporters.ts`**: Pure TypeScript serializers for `.TXT`, `.CSV`, `.JSON`, and an RFC-compliant CRC32 PKZIP archive builder (`createZipArchiveBytes`) requiring zero native or third-party compression packages.
6. **`src/workers/turbo.worker.ts` & `src/hooks/useMailFilterEngine.ts`**: Hybrid execution router that uses `/api/filter` for standard payloads (`<= 3.8 MB`) and seamlessly delegates massive datasets (`> 3.8 MB`) to a dedicated Web Worker.
7. **`src/components/*`**: Modular, accessible UI widgets (`Masthead`, `PipelineCascade`, `IntakeConsole`, `TelemetrySummary`, `DomainBucketCard`, `AuditInspector`).
