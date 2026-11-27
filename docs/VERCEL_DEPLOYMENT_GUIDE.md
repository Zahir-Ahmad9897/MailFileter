# 1-Click Vercel Deployment Guide

## Option A: Deploy via GitHub / GitLab / Bitbucket (Recommended)

1. Push `mailfilter-studio-next/` to a Git repository.
2. Open [vercel.com/new](https://vercel.com/new) and import the repository.
3. Vercel automatically detects **Next.js** (`npm run build`). Leave all build settings at their defaults and click **Deploy**.

## Option B: Deploy via Vercel CLI

```bash
npm install -g vercel
cd mailfilter-studio-next
vercel --prod
```

## Serverless Payload Ceiling Protection

Vercel enforces a **4.5 MB** request body limit on Serverless Functions. `useMailFilterEngine.ts` automatically monitors payload byte length (`SERVER_PAYLOAD_CEILING_BYTES = 3.8 MB`):
- Requests `<= 3.8 MB` execute on `/api/filter`.
- Larger files (`10 MB` – `100 MB+`) run locally inside `src/workers/turbo.worker.ts` at full native V8 speed with zero network upload latency and zero HTTP `413` errors.
