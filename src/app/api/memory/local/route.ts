import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionState } from "@/lib/auth/session";
import { isLocalMemoryItem, type LocalMemoryItem } from "@/lib/memory/local-store";
import {
  ingestPersistedMemoryCandidates,
  listPersistedLocalMemories,
  syncPersistedLocalMemories,
  updatePersistedLocalMemory,
} from "@/lib/memory/local-persistence";
import { approvedMemoryCandidateSchema } from "@/lib/validation/memory";

const requestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("ingest"), candidates: z.array(approvedMemoryCandidateSchema) }),
  z.object({
    operation: z.literal("sync"),
    items: z.array(z.custom<LocalMemoryItem>((value) => isLocalMemoryItem(value))),
  }),
  z.object({
    operation: z.enum(["keep", "dismiss", "restore"]),
    id: z.string().trim().min(1).max(120),
  }),
  z.object({
    operation: z.literal("correct"),
    id: z.string().trim().min(1).max(120),
    statement: z.string().trim().min(1).max(1000),
  }),
]);

async function authorized() {
  const session = await getSessionState();
  return !session.configured || Boolean(session.user);
}

export async function GET() {
  if (!(await authorized()))
    return NextResponse.json({ error: "Sign in to use memory." }, { status: 401 });
  try {
    return NextResponse.json({ items: await listPersistedLocalMemories() });
  } catch {
    return NextResponse.json({ error: "Local memory could not be read." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!(await authorized()))
    return NextResponse.json({ error: "Sign in to use memory." }, { status: 401 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid memory request." }, { status: 400 });

  try {
    const body = parsed.data;
    const items =
      body.operation === "ingest"
        ? await ingestPersistedMemoryCandidates(body.candidates)
        : body.operation === "sync"
          ? await syncPersistedLocalMemories(body.items)
          : await updatePersistedLocalMemory({
              id: body.id,
              action: body.operation,
              statement: body.operation === "correct" ? body.statement : undefined,
            });
    return NextResponse.json({ items });
  } catch (error) {
    const status = error instanceof Error && error.message === "Memory not found." ? 404 : 500;
    return NextResponse.json(
      { error: status === 404 ? "Memory not found." : "Local memory could not be saved." },
      { status }
    );
  }
}
