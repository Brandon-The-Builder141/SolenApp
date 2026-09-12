import { realpath, stat } from "node:fs/promises";
import path from "node:path";

const PROTECTED_SEGMENTS = new Set([".git", ".next", ".solen", "node_modules"]);

function workspaceRoot() {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd());
}

function isInside(root: string, target: string) {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function isProtected(relative: string) {
  return relative
    .split(/[\\/]+/)
    .some(
      (segment) =>
        PROTECTED_SEGMENTS.has(segment.toLowerCase()) ||
        segment.toLowerCase() === ".env" ||
        segment.toLowerCase().startsWith(".env.")
    );
}

function hasUnsafeWindowsSegment(relative: string) {
  return relative.split(/[\\/]+/).some((segment) => {
    const base = segment.split(".")[0]?.toLowerCase();
    return (
      segment.includes(":") ||
      /[. ]$/.test(segment) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(base)
    );
  });
}

export function normalizeWorkspacePath(rawPath: string, { allowRoot = true } = {}) {
  const clean = rawPath.trim().replace(/^\.([\\/])/, "");
  const root = workspaceRoot();
  const resolved = path.resolve(/*turbopackIgnore: true*/ root, clean || ".");
  const relative = path.relative(root, resolved);

  if (!isInside(root, resolved) || (!allowRoot && relative === "")) {
    throw new Error("That path is outside Solen's safe workspace area.");
  }
  if (relative && isProtected(relative)) {
    throw new Error("That path is protected and is not available to Solen's file tools.");
  }
  if (relative && hasUnsafeWindowsSegment(relative)) {
    throw new Error("That path uses a Windows-reserved name or stream syntax.");
  }

  return { root, resolved, relative: relative.replaceAll(path.sep, "/") || "." };
}

export async function assertExistingWorkspacePath(target: {
  root: string;
  resolved: string;
  relative: string;
}) {
  const [realRoot, realTarget] = await Promise.all([
    realpath(target.root),
    realpath(target.resolved),
  ]);
  if (!isInside(realRoot, realTarget)) {
    throw new Error("That path resolves outside Solen's safe workspace area.");
  }
  return realTarget;
}

export async function assertWorkspaceParent(target: {
  root: string;
  resolved: string;
  relative: string;
}) {
  let existing = path.dirname(target.resolved);
  for (;;) {
    if (await stat(existing).catch(() => null)) break;
    const parent = path.dirname(existing);
    if (parent === existing) throw new Error("No safe workspace parent exists for that path.");
    existing = parent;
  }

  const [realRoot, realParent] = await Promise.all([realpath(target.root), realpath(existing)]);
  if (!isInside(realRoot, realParent)) {
    throw new Error("That path resolves outside Solen's safe workspace area.");
  }
}
