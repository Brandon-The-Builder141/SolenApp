import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { assertExistingWorkspacePath, normalizeWorkspacePath } from "@/lib/tools/workspace-path";

export type ReadOnlyToolName = "list_directory" | "read_file" | "search_files";

export interface ToolExecution {
  name: string;
  input: Record<string, string | number | boolean>;
  ok: boolean;
  summary: string;
  content: string;
}

export interface ToolIntent {
  name: ReadOnlyToolName;
  path?: string;
  query?: string;
}

const MAX_FILE_BYTES = 32_000;
const MAX_SEARCH_FILES = 80;
const MAX_SEARCH_MATCHES = 24;
const IGNORED_DIRS = new Set([".git", ".next", "node_modules", "coverage", "dist", "build"]);
const IGNORED_FILES = new Set([".env", ".env.local", ".env.example", "dev.err.log", "dev.out.log"]);

function workspaceRoot() {
  return process.cwd();
}

function latestUserMessage(messages: { role: string; content: string }[]) {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}

function quotedText(text: string) {
  return text.match(/["'`](.+?)["'`]/)?.[1]?.trim();
}

function displayPath(relativePath: string) {
  return relativePath === "." ? "workspace root" : relativePath;
}

function extractPath(text: string) {
  const quoted = quotedText(text);
  if (quoted && !/\s/.test(quoted)) return quoted;

  if (/\breadme\b/i.test(text)) return "README.md";

  const explicitFile = text.match(/\b([\w@./\\-]+\.(?:ts|tsx|js|jsx|json|md|css|sql|txt))\b/i);
  if (explicitFile) return explicitFile[1];

  const match = text.match(
    /\b(?:file|folder|directory|path)\s+(?:at|called|named)?\s*([.\w@:/\\-][\w@./:\\ -]*)/i
  );
  return match?.[1]?.replace(/[?.!,]+$/, "").trim();
}

function extractSearchQuery(text: string) {
  const quoted = quotedText(text);
  if (quoted) return quoted;

  const match = text.match(/\b(?:search|find|look for|grep|rg)\s+(?:for\s+)?(.+?)(?:\s+in\b|$)/i);
  return match?.[1]?.replace(/[?.!,]+$/, "").trim();
}

function extractSearchPath(text: string) {
  const match = text.match(/\bin\s+([.\w@:/\\-][\w@./:\\ -]*)$/i);
  const searchPath = match?.[1]?.replace(/[?.!,]+$/, "").trim();
  if (!searchPath || /^(the\s+)?(project|workspace|repo|repository)$/i.test(searchPath)) {
    return undefined;
  }
  return searchPath;
}

export function detectReadOnlyToolIntent(
  messages: { role: string; content: string }[]
): ToolIntent | null {
  const latest = latestUserMessage(messages);

  if (
    /\b(read|open|show|inspect|cat)\b/i.test(latest) &&
    /\b(file|README|\.tsx|\.ts|\.md|\.json|\.css)\b/i.test(latest)
  ) {
    return { name: "read_file", path: extractPath(latest) };
  }

  if (
    /\b(list|show|scan|what'?s in|whats in)\b/i.test(latest) &&
    /\b(folder|directory|files|workspace|project)\b/i.test(latest)
  ) {
    return { name: "list_directory", path: extractPath(latest) };
  }

  if (/\b(search|find|look for|grep|rg)\b/i.test(latest)) {
    const query = extractSearchQuery(latest);
    if (query) return { name: "search_files", path: extractSearchPath(latest), query };
  }

  return null;
}

export async function executeReadOnlyTool(intent: ToolIntent): Promise<ToolExecution> {
  if (intent.name === "list_directory") return listDirectory(intent.path);
  if (intent.name === "read_file") return readWorkspaceFile(intent.path);
  return searchFiles(intent.query ?? "", intent.path);
}

async function listDirectory(rawPath?: string): Promise<ToolExecution> {
  const target = normalizeWorkspacePath(rawPath ?? ".");
  const safePath = await assertExistingWorkspacePath(target);
  const entries = await readdir(/*turbopackIgnore: true*/ safePath, { withFileTypes: true });
  const visible = entries
    .filter((entry) => !IGNORED_DIRS.has(entry.name) && !IGNORED_FILES.has(entry.name))
    .slice(0, 80)
    .map((entry) => `${entry.isDirectory() ? "dir " : "file"} ${entry.name}`);

  return {
    name: "list_directory",
    input: { path: target.relative },
    ok: true,
    summary: `Listed ${visible.length} entries in ${displayPath(target.relative)}.`,
    content: visible.join("\n") || "No visible entries.",
  };
}

async function readWorkspaceFile(rawPath?: string): Promise<ToolExecution> {
  const target = normalizeWorkspacePath(rawPath ?? ".");
  const safePath = await assertExistingWorkspacePath(target);
  const info = await stat(/*turbopackIgnore: true*/ safePath);
  if (!info.isFile()) throw new Error("That path is not a file.");
  if (info.size > MAX_FILE_BYTES) {
    throw new Error(`That file is too large for read-only preview (${info.size} bytes).`);
  }

  const content = await readFile(/*turbopackIgnore: true*/ safePath, "utf8");
  return {
    name: "read_file",
    input: { path: target.relative },
    ok: true,
    summary: `Read ${displayPath(target.relative)}.`,
    content: content.slice(0, MAX_FILE_BYTES),
  };
}

async function searchFiles(query: string, rawPath?: string): Promise<ToolExecution> {
  if (!query.trim()) throw new Error("Search needs a query.");

  const target = normalizeWorkspacePath(rawPath ?? ".");
  const safeRoot = await assertExistingWorkspacePath(target);
  const matches: string[] = [];
  const files = await collectFiles(safeRoot);

  for (const file of files.slice(0, MAX_SEARCH_FILES)) {
    const relative = path.relative(workspaceRoot(), file);
    let safeFile: string;
    try {
      safeFile = await assertExistingWorkspacePath(normalizeWorkspacePath(relative));
    } catch {
      continue;
    }
    const info = await stat(safeFile).catch(() => null);
    if (!info?.isFile() || info.size > MAX_FILE_BYTES) continue;

    const text = await readFile(safeFile, "utf8").catch(() => "");
    const lines = text.split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (!line.toLowerCase().includes(query.toLowerCase())) continue;
      matches.push(`${path.relative(workspaceRoot(), file)}:${index + 1}: ${line.trim()}`);
      if (matches.length >= MAX_SEARCH_MATCHES) break;
    }
    if (matches.length >= MAX_SEARCH_MATCHES) break;
  }

  return {
    name: "search_files",
    input: { path: target.relative, query },
    ok: true,
    summary: `Found ${matches.length} matches for "${query}".`,
    content: matches.join("\n") || "No matches found.",
  };
}

async function collectFiles(root: string): Promise<string[]> {
  const found: string[] = [];
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    if (IGNORED_FILES.has(entry.name)) continue;
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await collectFiles(fullPath)));
    } else {
      found.push(fullPath);
    }
    if (found.length >= MAX_SEARCH_FILES) break;
  }

  return found;
}
