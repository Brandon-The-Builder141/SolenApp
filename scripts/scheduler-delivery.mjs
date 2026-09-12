import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

async function retryFileOperation(operation) {
  const delays = [50, 100, 200, 400, 800];
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); } catch (error) {
      if (!["EPERM", "EACCES", "EBUSY"].includes(error.code ?? "") || attempt >= delays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

export async function readDeliveredIds(file) {
  try {
    const ids = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) throw new Error("Invalid scheduler delivery history");
    return new Set(ids);
  } catch (error) {
    if (error.code === "ENOENT") return new Set();
    throw error;
  }
}

export async function saveDeliveredIds(file, ids) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify([...ids]), "utf8");
    await retryFileOperation(() => rename(temp, file));
  } finally {
    await retryFileOperation(() => rm(temp, { force: true })).catch(() => {});
  }
}

export async function mergeLegacyDeliveredIds(delivered, files, onError = () => {}) {
  for (const file of files) {
    try {
      for (const id of await readDeliveredIds(file)) delivered.add(id);
    } catch (error) {
      onError(error, file);
    }
  }
  return delivered;
}

export async function deliverQueuedNotifications({ notifications, delivered, startedAt, show, save, onError }) {
  for (const item of notifications) {
    if (!item || typeof item.id !== "string" || typeof item.title !== "string" || !Number.isFinite(item.firedAtMs) || (item.readAtMs !== null && !Number.isFinite(item.readAtMs))) throw new Error("Invalid queued reminder");
    if (delivered.has(item.id) || (item.readAtMs !== null && item.firedAtMs < startedAt)) continue;
    try {
      await show("Solen reminder", item.title);
      const next = new Set([...delivered, item.id]);
      await save(next);
      delivered.add(item.id);
    } catch (error) {
      onError(error);
    }
  }
}
