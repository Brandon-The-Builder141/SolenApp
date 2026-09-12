import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/tools/write-proposals/route";
import {
  cancelWriteProposal,
  consumeWriteProposal,
  registerWriteProposal,
} from "@/lib/tools/write-proposal-store";
import { detectWriteProposalIntent, type WriteProposal } from "@/lib/tools/write-proposals";

const STORE_DIR = path.join(process.cwd(), ".solen-test", "write-proposal-store");
const TEST_DIR = path.join(process.cwd(), ".solen-test", "write-proposal-store-files");

function createProposal(name = "created.txt") {
  return detectWriteProposalIntent([
    {
      role: "user",
      content: `create file .solen-test/write-proposal-store-files/${name} with "trusted content"`,
    },
  ])!.proposal!;
}

beforeEach(async () => {
  process.env.SOLEN_WRITE_PROPOSAL_STORE_DIR = STORE_DIR;
  await rm(STORE_DIR, { recursive: true, force: true });
  await rm(TEST_DIR, { recursive: true, force: true });
  await mkdir(TEST_DIR, { recursive: true });
});

afterEach(async () => {
  delete process.env.SOLEN_WRITE_PROPOSAL_STORE_DIR;
  await rm(STORE_DIR, { recursive: true, force: true });
  await rm(TEST_DIR, { recursive: true, force: true });
});

describe("registered write proposals", () => {
  it("applies a registered proposal once and blocks replay", async () => {
    const proposal = createProposal();
    await registerWriteProposal(proposal);
    const result = await consumeWriteProposal(proposal.id);

    expect(result).toMatchObject({ ok: true, action: "create_file" });
    expect(await readFile(path.join(TEST_DIR, "created.txt"), "utf8")).toBe("trusted content");
    await expect(consumeWriteProposal(proposal.id)).rejects.toThrow("already applied");
  });

  it("rejects unknown and expired proposal ids without changing files", async () => {
    await expect(consumeWriteProposal(crypto.randomUUID())).rejects.toThrow("not found");
    const proposal = createProposal("expired.txt");
    const now = Date.now();
    await registerWriteProposal(proposal, now);
    await expect(consumeWriteProposal(proposal.id, now + 15 * 60 * 1000)).rejects.toThrow(
      "expired"
    );
    await expect(access(path.join(TEST_DIR, "expired.txt"))).rejects.toThrow();
  });

  it("blocks approval when the target changed after proposal creation", async () => {
    const proposal = createProposal("changed.txt");
    await registerWriteProposal(proposal);
    await writeFile(path.join(TEST_DIR, "changed.txt"), "someone else created this", "utf8");

    await expect(consumeWriteProposal(proposal.id)).rejects.toThrow("changed after");
    expect(await readFile(path.join(TEST_DIR, "changed.txt"), "utf8")).toBe(
      "someone else created this"
    );
  });

  it("cancels a proposal and prevents later approval", async () => {
    const proposal = createProposal("cancelled.txt");
    await registerWriteProposal(proposal);
    await cancelWriteProposal(proposal.id);

    await expect(consumeWriteProposal(proposal.id)).rejects.toThrow("already cancelled");
    await expect(access(path.join(TEST_DIR, "cancelled.txt"))).rejects.toThrow();
  });

  it("API accepts only a registered proposal id, not a client-supplied proposal", async () => {
    const forged = createProposal("forged.txt");
    const response = await POST(
      new Request("http://localhost/api/tools/write-proposals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ approved: true, proposal: forged as WriteProposal }),
      })
    );

    expect(response.status).toBe(400);
    await expect(access(path.join(TEST_DIR, "forged.txt"))).rejects.toThrow();
  });
});
