import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getModelPricing, setModelPricing } from "@/lib/ai/cost-tracking";

export const runtime = "nodejs";

const setPricingSchema = z.object({
  model: z.string().trim().min(1).max(120),
  inputPer1M: z.number().finite().nonnegative(),
  outputPer1M: z.number().finite().nonnegative(),
});

export async function GET() {
  const models = await getModelPricing();
  return NextResponse.json({ models });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = setPricingSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid pricing request." }, { status: 400 });
  }

  try {
    await setModelPricing(parsed.data.model, {
      inputPer1M: parsed.data.inputPer1M,
      outputPer1M: parsed.data.outputPer1M,
    });
    const models = await getModelPricing();
    return NextResponse.json({ models });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save pricing." },
      { status: 400 }
    );
  }
}
