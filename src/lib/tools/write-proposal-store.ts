import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { withLocalFileLock, writeAtomicJson } from "@/lib/storage/local-file";
import {
  applyWriteProposal,
  snapshotWriteProposalTarget,
  writeProposalSchema,
  type WriteProposal,
  type WriteTargetSnapshot,
} from "@/lib/tools/write-proposals";

const PROPOSAL_TTL_MS = 15 * 60 * 1000;
const HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const snapshotPartSchema = z
  .object({
    kind: z.enum(["file", "directory", "other"]),
    size: z.number().finite().nonnegative(),
    mtimeMs: z.number().finite().nonnegative(),
  })
  .nullable();
const recordSchema = z.object({
  proposal: writeProposalSchema,
  snapshot: z.object({ source: snapshotPartSchema, destination: snapshotPartSchema }),
  status: z.enum(["pending", "applying", "applied", "cancelled", "failed", "expired"]),
  expiresAtMs: z.number().finite(),
  updatedAtMs: z.number().finite(),
  resultSummary: z.string().optional(),
  error: z.string().optional(),
});
const storeSchema = z.object({ version: z.literal(1), records: z.array(recordSchema) });
type ProposalRecord = z.infer<typeof recordSchema>;

function storePath() {
  const directory =
    process.env.SOLEN_WRITE_PROPOSAL_STORE_DIR || path.join(process.cwd(), ".solen");
  return path.join(directory, "write-proposals.json");
}

async function readStore(): Promise<ProposalRecord[]> {
  try {
    return storeSchema.parse(JSON.parse(await readFile(storePath(), "utf8"))).records;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function writeStore(records: ProposalRecord[]) {
  await writeAtomicJson(storePath(), storeSchema.parse({ version: 1, records }), () =>
    console.error("[Solen] Write-proposal temporary-file cleanup failed.")
  );
}

function retained(records: ProposalRecord[], nowMs: number) {
  return records.filter(
    (record) => record.status === "pending" || nowMs - record.updatedAtMs < HISTORY_RETENTION_MS
  );
}

function sameSnapshot(left: WriteTargetSnapshot, right: WriteTargetSnapshot) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export async function registerWriteProposal(proposal: WriteProposal, nowMs = Date.now()) {
  const snapshot = await snapshotWriteProposalTarget(proposal);
  await withLocalFileLock(storePath(), async () => {
    const records = retained(await readStore(), nowMs);
    if (records.some((record) => record.proposal.id === proposal.id)) {
      throw new Error("That write proposal is already registered.");
    }
    records.push({
      proposal,
      snapshot,
      status: "pending",
      expiresAtMs: nowMs + PROPOSAL_TTL_MS,
      updatedAtMs: nowMs,
    });
    await writeStore(records);
  });
}

export async function consumeWriteProposal(id: string, nowMs = Date.now()) {
  return withLocalFileLock(storePath(), async () => {
    const records = retained(await readStore(), nowMs);
    const record = records.find((item) => item.proposal.id === id);
    if (!record) throw new Error("That write proposal was not found.");
    if (record.status !== "pending") {
      throw new Error(`That write proposal is already ${record.status}.`);
    }
    if (record.expiresAtMs <= nowMs) {
      record.status = "expired";
      record.updatedAtMs = nowMs;
      await writeStore(records);
      throw new Error("That write proposal expired. Ask Solen to prepare it again.");
    }

    const currentSnapshot = await snapshotWriteProposalTarget(record.proposal);
    if (!sameSnapshot(record.snapshot, currentSnapshot)) {
      record.status = "failed";
      record.updatedAtMs = nowMs;
      record.error = "Target changed after proposal creation.";
      await writeStore(records);
      throw new Error(
        "That file changed after the proposal was prepared. Review a fresh proposal."
      );
    }

    record.status = "applying";
    record.updatedAtMs = nowMs;
    await writeStore(records);
    try {
      const result = await applyWriteProposal(record.proposal);
      record.status = "applied";
      record.resultSummary = result.summary;
      record.updatedAtMs = Date.now();
      await writeStore(records);
      return result;
    } catch (error) {
      record.status = "failed";
      record.error = error instanceof Error ? error.message : "Write failed.";
      record.updatedAtMs = Date.now();
      await writeStore(records);
      throw error;
    }
  });
}

export async function cancelWriteProposal(id: string, nowMs = Date.now()) {
  return withLocalFileLock(storePath(), async () => {
    const records = retained(await readStore(), nowMs);
    const record = records.find((item) => item.proposal.id === id);
    if (!record) return;
    if (record.status !== "pending")
      throw new Error(`That write proposal is already ${record.status}.`);
    record.status = "cancelled";
    record.updatedAtMs = nowMs;
    await writeStore(records);
  });
}
