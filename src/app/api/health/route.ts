import { NextResponse } from "next/server";
import { DOMAIN_RULES, ENGINE_VERSION } from "@/lib/rules";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    status: "operational",
    service: "MailFilter Studio Next",
    engineVersion: ENGINE_VERSION,
    ruleBucketsCount: DOMAIN_RULES.length,
    runtime: "Next.js App Router (Node.js / Vercel Serverless)",
    timestamp: new Date().toISOString(),
  });
}
