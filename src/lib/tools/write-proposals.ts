import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { withLocalFileLock, writeAtomicFile } from "@/lib/storage/local-file";
import {
  assertExistingWorkspacePath,
  assertWorkspaceParent,
  normalizeWorkspacePath,
} from "@/lib/tools/workspace-path";

export type WriteProposalAction =
  "create_file" | "replace_file" | "delete_path" | "move_path" | "replace_text";

export interface WriteProposal {
  id: string;
  action: WriteProposalAction;
  path: string;
  content: string;
  destinationPath?: string;
  find?: string;
  replace?: string;
  status: "pending";
  summary: string;
  createdAt: string;
}

export interface WriteProposalResult {
  proposal?: WriteProposal;
  summary: string;
}

const MAX_WRITE_BYTES = 64_000;

export const writeProposalSchema = z.object({
  id: z.string().min(8),
  action: z.enum(["create_file", "replace_file", "delete_path", "move_path", "replace_text"]),
  path: z.string().min(1).max(240),
  content: z.string().max(MAX_WRITE_BYTES),
  destinationPath: z.string().min(1).max(240).optional(),
  find: z.string().max(4_000).optional(),
  replace: z.string().max(8_000).optional(),
  status: z.literal("pending"),
  summary: z.string().min(1).max(500),
  createdAt: z.string().datetime(),
});

export const applyWriteProposalSchema = z.object({
  approved: z.literal(true),
  proposalId: z.string().uuid(),
});

export interface WriteTargetSnapshot {
  source: { kind: "file" | "directory" | "other"; size: number; mtimeMs: number } | null;
  destination: { kind: "file" | "directory" | "other"; size: number; mtimeMs: number } | null;
}

function workspaceRoot() {
  return process.cwd();
}

function latestUserMessage(messages: { role: string; content: string }[]) {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}

function quotedText(text: string) {
  return text.match(/["'`]([\s\S]+?)["'`]/)?.[1]?.trim();
}

function extractTargetPath(text: string) {
  const explicitFile = text.match(
    /(^|\s)((?:\.\.[/\\])?[\w@./\\-]+\.(?:ts|tsx|js|jsx|json|md|css|sql|txt))\b/i
  );
  if (explicitFile) return explicitFile[2]?.replace(/[?.!,]+$/, "").trim();

  const explicitPath = text.match(
    /\b(?:file|folder|directory|path)\s+((?:\.\.?[/\\])?[\w@./\\ -]+)\b/i
  );
  return explicitPath?.[1]?.replace(/[?.!,]+$/, "").trim();
}

function extractDestinationPath(text: string) {
  const match = text.match(
    /\b(?:to|as|into)\s+((?:\.\.?[/\\])?[\w@./\\ -]+\.(?:ts|tsx|js|jsx|json|md|css|sql|txt)|(?:\.\.?[/\\])?[\w@./\\ -]+)\b/i
  );
  return match?.[1]?.replace(/[?.!,]+$/, "").trim();
}

function extractReplacement(text: string) {
  const quoted = [...text.matchAll(/["'`]([\s\S]+?)["'`]/g)].map((match) => match[1]);
  if (quoted.length >= 2) return { find: quoted[0].trim(), replace: quoted[1].trim() };

  const match = text.match(/\b(?:replace|change)\s+(.+?)\s+(?:with|to)\s+(.+?)(?:\s+in\b|$)/i);
  if (!match) return null;
  return {
    find: match[1].replace(/[?.!,]+$/, "").trim(),
    replace: match[2].replace(/[?.!,]+$/, "").trim(),
  };
}

function classifyWriteAction(text: string): WriteProposalAction | null {
  if (
    /\b(delete|remove)\b/i.test(text) &&
    /\b(file|folder|directory|path|\.ts|\.tsx|\.md|\.json|\.txt)\b/i.test(text)
  ) {
    return "delete_path";
  }

  if (
    /\b(rename|move)\b/i.test(text) &&
    /\b(file|folder|directory|path|\.ts|\.tsx|\.md|\.json|\.txt)\b/i.test(text)
  ) {
    return "move_path";
  }

  if (/\b(replace|change)\b/i.test(text) && /\b(with|to)\b/i.test(text) && /\bin\b/i.test(text)) {
    return "replace_text";
  }

  if (
    /\b(create|make|add|new)\b/i.test(text) &&
    /\b(file|\.ts|\.tsx|\.md|\.json|\.txt)\b/i.test(text)
  ) {
    return "create_file";
  }

  if (
    /\b(replace|overwrite|update)\b/i.test(text) &&
    /\b(file|\.ts|\.tsx|\.md|\.json|\.txt)\b/i.test(text)
  ) {
    return "replace_file";
  }

  return null;
}

export function detectWriteProposalIntent(
  messages: { role: string; content: string }[]
): WriteProposalResult | null {
  const latest = latestUserMessage(messages);
  const action = classifyWriteAction(latest);
  if (!action) return null;

  const targetPath = extractTargetPath(latest);
  if (!targetPath) {
    return {
      summary: "I can draft that, but I need a specific workspace file path first.",
    };
  }

  const content = quotedText(latest) ?? "";
  const target = normalizeWorkspacePath(targetPath, { allowRoot: false });
  const rawDestinationPath = action === "move_path" ? extractDestinationPath(latest) : undefined;
  const destinationPath =
    action === "move_path" && rawDestinationPath
      ? normalizeWorkspacePath(rawDestinationPath, { allowRoot: false }).relative
      : undefined;
  const replacement = action === "replace_text" ? extractReplacement(latest) : null;

  if (action === "move_path" && !destinationPath) {
    return { summary: "I can move or rename that, but I need the destination path too." };
  }

  if (action === "replace_text" && (!replacement?.find || replacement.replace === undefined)) {
    return {
      summary:
        "I can patch that file, but I need the exact text to replace and the replacement text.",
    };
  }

  const proposal: WriteProposal = {
    id: crypto.randomUUID(),
    action,
    path: target.relative,
    content: action === "replace_text" ? "" : content,
    destinationPath,
    find: replacement?.find,
    replace: replacement?.replace,
    status: "pending",
    summary: summarizeProposal(action, target.relative, content, destinationPath, replacement),
    createdAt: new Date().toISOString(),
  };

  return { proposal, summary: `Prepared write proposal: ${proposal.summary}` };
}

function summarizeProposal(
  action: WriteProposalAction,
  targetPath: string,
  content: string,
  destinationPath?: string,
  replacement?: { find: string; replace: string } | null
) {
  if (action === "create_file") {
    return `Create ${targetPath}${content ? " with the provided content" : " after review"}.`;
  }
  if (action === "replace_file") {
    return `Replace ${targetPath}${content ? " with the provided content" : " after review"}.`;
  }
  if (action === "delete_path") {
    return `Delete ${targetPath} after approval.`;
  }
  if (action === "move_path") {
    return `Move or rename ${targetPath} to ${destinationPath} after approval.`;
  }
  return `Patch ${targetPath}: replace "${replacement?.find}" with "${replacement?.replace}".`;
}

export async function applyWriteProposal(proposal: WriteProposal) {
  const parsed = writeProposalSchema.parse(proposal);
  return withLocalFileLock(path.join(workspaceRoot(), ".solen", "file-actions"), () =>
    applyWriteProposalLocked(parsed)
  );
}

export async function snapshotWriteProposalTarget(
  proposal: WriteProposal
): Promise<WriteTargetSnapshot> {
  const parsed = writeProposalSchema.parse(proposal);

  async function snapshot(rawPath: string) {
    const target = normalizeWorkspacePath(rawPath, { allowRoot: false });
    const info = await lstat(/*turbopackIgnore: true*/ target.resolved).catch(() => null);
    if (!info) {
      await assertWorkspaceParent(target);
      return null;
    }
    await assertExistingWorkspacePath(target);
    return {
      kind: info.isFile()
        ? ("file" as const)
        : info.isDirectory()
          ? ("directory" as const)
          : ("other" as const),
      size: info.size,
      mtimeMs: info.mtimeMs,
    };
  }

  return {
    source: await snapshot(parsed.path),
    destination: parsed.destinationPath ? await snapshot(parsed.destinationPath) : null,
  };
}

async function applyWriteProposalLocked(parsed: WriteProposal) {
  const target = normalizeWorkspacePath(parsed.path, { allowRoot: false });
  const bytes = Buffer.byteLength(parsed.content, "utf8");

  if (bytes > MAX_WRITE_BYTES) {
    throw new Error(`Proposed write is too large (${bytes} bytes).`);
  }

  const existing = await lstat(/*turbopackIgnore: true*/ target.resolved).catch(() => null);
  if (parsed.action === "create_file" && existing) {
    throw new Error("That file already exists. Use a replace proposal instead.");
  }
  if (parsed.action === "replace_file" && !existing?.isFile()) {
    throw new Error("That file does not exist. Use a create proposal instead.");
  }
  if ((parsed.action === "delete_path" || parsed.action === "move_path") && !existing) {
    throw new Error("That path does not exist.");
  }
  if (parsed.action === "replace_text" && !existing?.isFile()) {
    throw new Error("That file does not exist.");
  }
  if (existing) await assertExistingWorkspacePath(target);
  if (
    existing?.isSymbolicLink() &&
    (parsed.action === "replace_file" || parsed.action === "replace_text")
  ) {
    throw new Error("Solen will not write through a symbolic link.");
  }

  if (parsed.action === "delete_path") {
    await rm(/*turbopackIgnore: true*/ target.resolved, { recursive: true, force: false });
    return {
      ok: true,
      path: target.relative,
      action: parsed.action,
      bytes: 0,
      summary: `Deleted ${target.relative}.`,
    };
  }

  if (parsed.action === "move_path") {
    if (!parsed.destinationPath) throw new Error("Move proposals require a destination path.");
    const destination = normalizeWorkspacePath(parsed.destinationPath, { allowRoot: false });
    const destinationExists = await lstat(/*turbopackIgnore: true*/ destination.resolved).catch(
      () => null
    );
    if (destinationExists) throw new Error("Destination already exists.");
    await assertWorkspaceParent(destination);
    await mkdir(/*turbopackIgnore: true*/ path.dirname(destination.resolved), { recursive: true });
    await rename(/*turbopackIgnore: true*/ target.resolved, destination.resolved);
    return {
      ok: true,
      path: target.relative,
      destinationPath: destination.relative,
      action: parsed.action,
      bytes: 0,
      summary: `Moved ${target.relative} to ${destination.relative}.`,
    };
  }

  if (parsed.action === "replace_text") {
    if (!parsed.find) throw new Error("Patch proposals require text to find.");
    const current = await readFile(/*turbopackIgnore: true*/ target.resolved, "utf8");
    if (!current.includes(parsed.find)) {
      throw new Error("The text to replace was not found in that file.");
    }
    const next = current.replace(parsed.find, parsed.replace ?? "");
    const nextBytes = Buffer.byteLength(next, "utf8");
    if (nextBytes > MAX_WRITE_BYTES) {
      throw new Error(`Patched file would be too large (${nextBytes} bytes).`);
    }
    await writeAtomicFile(target.resolved, next, () =>
      console.error("[Solen] File patch temporary-file cleanup failed.")
    );
    return {
      ok: true,
      path: target.relative,
      action: parsed.action,
      bytes: nextBytes,
      summary: `Patched ${target.relative}.`,
    };
  }

  await assertWorkspaceParent(target);
  await mkdir(/*turbopackIgnore: true*/ path.dirname(target.resolved), { recursive: true });
  if (parsed.action === "create_file") {
    await writeFile(/*turbopackIgnore: true*/ target.resolved, parsed.content, {
      encoding: "utf8",
      flag: "wx",
    });
  } else {
    await writeAtomicFile(target.resolved, parsed.content, () =>
      console.error("[Solen] File replacement temporary-file cleanup failed.")
    );
  }

  return {
    ok: true,
    path: target.relative,
    action: parsed.action,
    bytes,
    summary:
      parsed.action === "create_file"
        ? `Created ${target.relative}.`
        : `Replaced ${target.relative}.`,
  };
}
