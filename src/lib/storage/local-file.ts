import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const EMPTY_LOCK_GRACE_MS = 2_000;

interface LockOwner {
  pid: number;
  token: string;
  acquiredAtMs: number;
}

export async function retryLocalFileOperation<T>(operation: () => Promise<T>): Promise<T> {
  const delays = [50, 100, 200, 400, 800];
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (
        !["EPERM", "EACCES", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "") ||
        attempt >= delays.length
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

export async function writeAtomicJson(target: string, data: unknown, cleanupError?: () => void) {
  await mkdir(/*turbopackIgnore: true*/ path.dirname(target), { recursive: true });
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(/*turbopackIgnore: true*/ temporary, JSON.stringify(data, null, 2), "utf8");
    await retryLocalFileOperation(() => rename(/*turbopackIgnore: true*/ temporary, target));
  } finally {
    await retryLocalFileOperation(() =>
      rm(/*turbopackIgnore: true*/ temporary, { force: true })
    ).catch(() => cleanupError?.());
  }
}

export async function writeAtomicFile(
  target: string,
  data: string | Uint8Array,
  cleanupError?: () => void
) {
  await mkdir(/*turbopackIgnore: true*/ path.dirname(target), { recursive: true });
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(/*turbopackIgnore: true*/ temporary, data);
    await retryLocalFileOperation(() => rename(/*turbopackIgnore: true*/ temporary, target));
  } finally {
    await retryLocalFileOperation(() =>
      rm(/*turbopackIgnore: true*/ temporary, { force: true })
    ).catch(() => cleanupError?.());
  }
}

function processIsAlive(pid: number) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

async function readLockOwner(lock: string): Promise<LockOwner | null> {
  try {
    const value = JSON.parse(
      await readFile(/*turbopackIgnore: true*/ path.join(lock, "owner.json"), "utf8")
    ) as Partial<LockOwner>;
    return Number.isSafeInteger(value.pid) &&
      typeof value.token === "string" &&
      Number.isFinite(value.acquiredAtMs)
      ? (value as LockOwner)
      : null;
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT")
      return null;
    throw error;
  }
}

async function recoverAbandonedLock(lock: string) {
  const owner = await retryLocalFileOperation(() => readLockOwner(lock));
  if (owner && processIsAlive(owner.pid)) return false;
  if (!owner) {
    try {
      if (Date.now() - (await stat(/*turbopackIgnore: true*/ lock)).mtimeMs < EMPTY_LOCK_GRACE_MS)
        return false;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
      throw error;
    }
  }

  const abandoned = `${lock}.abandoned-${crypto.randomUUID()}`;
  try {
    await rename(/*turbopackIgnore: true*/ lock, abandoned);
  } catch (error) {
    if (
      ["ENOENT", "EEXIST", "EPERM", "EACCES", "EBUSY"].includes(
        (error as NodeJS.ErrnoException).code ?? ""
      )
    )
      return false;
    throw error;
  }
  await retryLocalFileOperation(() =>
    rm(/*turbopackIgnore: true*/ abandoned, { recursive: true, force: true })
  );
  return true;
}

/** Serializes a read-modify-write transaction across local processes. */
export async function withLocalFileLock<T>(target: string, task: () => Promise<T>): Promise<T> {
  await mkdir(/*turbopackIgnore: true*/ path.dirname(target), { recursive: true });
  const lock = `${target}.lock`;
  const deadline = Date.now() + 5000;
  const owner: LockOwner = {
    pid: process.pid,
    token: crypto.randomUUID(),
    acquiredAtMs: Date.now(),
  };
  for (;;) {
    try {
      await mkdir(/*turbopackIgnore: true*/ lock);
      await writeFile(
        /*turbopackIgnore: true*/ path.join(lock, "owner.json"),
        JSON.stringify(owner),
        { encoding: "utf8", flag: "wx" }
      );
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (await recoverAbandonedLock(lock)) continue;
      if (Date.now() >= deadline)
        throw new Error(`Local store lock is held by a live process: ${lock}`);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  let taskError: unknown;
  try {
    return await task();
  } catch (error) {
    taskError = error;
    throw error;
  } finally {
    try {
      const current = await retryLocalFileOperation(() => readLockOwner(lock));
      if (current?.token !== owner.token)
        throw new Error(`Local store lock ownership changed before release: ${lock}`);
      await retryLocalFileOperation(() => rm(/*turbopackIgnore: true*/ lock, { recursive: true }));
    } catch (releaseError) {
      if (!taskError) throw releaseError;
      console.error(
        "[Solen] Local store lock release failed after transaction error.",
        releaseError
      );
    }
  }
}
