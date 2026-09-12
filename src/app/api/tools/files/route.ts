import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionState } from "@/lib/auth/session";
import { executeReadOnlyTool } from "@/lib/tools/read-only-files";

const fileToolRequestSchema = z.object({
  name: z.enum(["list_directory", "read_file", "search_files"]),
  path: z.string().max(240).optional(),
  query: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  const session = await getSessionState();
  if (session.configured && !session.user) {
    return NextResponse.json({ error: "Sign in to use file tools." }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const parsed = fileToolRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid file tool request." }, { status: 400 });
  }

  try {
    const result = await executeReadOnlyTool(parsed.data);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "File tool failed." },
      { status: 400 }
    );
  }
}
