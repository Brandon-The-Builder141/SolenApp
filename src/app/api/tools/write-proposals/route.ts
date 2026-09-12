import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionState } from "@/lib/auth/session";
import { applyWriteProposalSchema } from "@/lib/tools/write-proposals";
import { cancelWriteProposal, consumeWriteProposal } from "@/lib/tools/write-proposal-store";

const decisionSchema = z.discriminatedUnion("approved", [
  applyWriteProposalSchema,
  z.object({ approved: z.literal(false), proposalId: z.string().uuid() }),
]);

export async function POST(request: Request) {
  const session = await getSessionState();
  if (session.configured && !session.user) {
    return NextResponse.json({ error: "Sign in to approve file changes." }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const parsed = decisionSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Write proposals require explicit approval and a valid pending proposal." },
      { status: 400 }
    );
  }

  try {
    if (!parsed.data.approved) {
      await cancelWriteProposal(parsed.data.proposalId);
      return NextResponse.json({ ok: true, summary: "Dismissed the write proposal." });
    }
    const result = await consumeWriteProposal(parsed.data.proposalId);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not apply that write proposal." },
      { status: 400 }
    );
  }
}
