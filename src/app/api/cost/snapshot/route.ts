import { NextRequest, NextResponse } from "next/server";
import { getCostSnapshot, type CostPeriod } from "@/lib/ai/cost-tracking";

export const runtime = "nodejs";

const PERIODS: CostPeriod[] = ["today", "week", "month", "all"];

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("period");
  const period = PERIODS.includes(raw as CostPeriod) ? (raw as CostPeriod) : "today";
  const snapshot = await getCostSnapshot(period);
  return NextResponse.json(snapshot);
}
