import { NextResponse } from "next/server";
import { DEFAULT_FILTER_OPTIONS, DOMAIN_RULES, ENGINE_VERSION } from "@/lib/rules";

export async function GET() {
  return NextResponse.json({
    engineVersion: ENGINE_VERSION,
    defaultOptions: DEFAULT_FILTER_OPTIONS,
    rules: DOMAIN_RULES,
  });
}
