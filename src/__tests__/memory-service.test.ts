import { describe, expect, it } from "vitest";
import { FakeMemoryRepository } from "@/repositories/memory-repository.fake";
import { MemoryError, MemoryService } from "@/services/memory-service";

const USER = "user_1";
const OTHER = "user_2";

function make() {
  const repo = new FakeMemoryRepository();
  return { repo, service: new MemoryService(repo) };
}

async function seed(
  service: MemoryService,
  statement = "User prefers one-step cooking guidance while cooking",
  category: "preference" | "fact" | "routine" | "food" = "preference"
) {
  return service.create(USER, { statement, category, notes: "", privacyScope: "private" });
}

describe("MemoryService.create", () => {
  it("creates an active, high-confidence memory with one evidence row and an audit event", async () => {
    const { service } = make();
    const memory = await seed(service);

    expect(memory.status).toBe("active");
    expect(memory.confidence).toBe(95);
    expect(memory.source).toBe("user");
    expect(memory.evidenceCount).toBe(1);
    expect(memory.userId).toBe(USER);
    expect(memory.pinnedAt).toBeNull();
  });

  it("records user_statement evidence on creation", async () => {
    const { repo, service } = make();
    const memory = await seed(service);

    const evidence = await repo.evidence(USER, memory.id);
    expect(evidence).toHaveLength(1);
    expect(evidence[0].kind).toBe("user_statement");
  });

  it("logs memory.create", async () => {
    const { repo, service } = make();
    const memory = await seed(service);

    expect(repo.auditLog.some((a) => a.action === "memory.create")).toBe(true);
    expect(repo.auditLog.find((a) => a.action === "memory.create")?.entityId).toBe(memory.id);
  });

  it("rejects an oversized statement", async () => {
    const { service } = make();
    await expect(
      service.create(USER, {
        statement: "a".repeat(1001),
        category: "fact",
        notes: "",
        privacyScope: "private",
      })
    ).rejects.toBeInstanceOf(MemoryError);
  });
});

describe("MemoryService.correct", () => {
  it("deprecates the old memory and creates a correction with provenance", async () => {
    const { repo, service } = make();
    const original = await seed(service);

    const result = await service.correct(USER, {
      memoryId: original.id,
      newStatement: "User now prefers instant rice",
      reason: "Preference changed",
    });

    expect(result.memory.id).not.toBe(original.id);
    expect(result.memory.statement).toBe("User now prefers instant rice");
    expect(result.memory.source).toBe("correction");
    expect(result.memory.evidenceCount).toBe(2);
    expect(result.supersededId).toBe(original.id);

    // Live list shows only the corrected version
    const list = await service.list(USER, { limit: 50 });
    expect(list.map((m) => m.id)).not.toContain(original.id);
    expect(list.map((m) => m.id)).toContain(result.memory.id);

    // The correction chain records the change
    const provenance = await service.provenance(USER, result.memory.id);
    expect(provenance.corrections).toHaveLength(1);
    expect(provenance.corrections[0].oldStatement).toContain("one-step");
    expect(provenance.corrections[0].newStatement).toBe("User now prefers instant rice");
    expect(provenance.corrections[0].replacementMemoryId).toBe(result.memory.id);

    expect(repo.auditLog.some((a) => a.action === "memory.correct")).toBe(true);
  });

  it("allows chained corrections to converge on the current truth", async () => {
    const { service } = make();
    const original = await seed(service);

    const first = await service.correct(USER, {
      memoryId: original.id,
      newStatement: "User now prefers instant rice",
    });
    await service.correct(USER, {
      memoryId: first.memory.id,
      newStatement: "User prefers jasmine rice again",
    });

    const list = await service.list(USER, { limit: 50 });
    expect(list).toHaveLength(1);
    expect(list[0].statement).toBe("User prefers jasmine rice again");
  });

  it("throws not-editable when nothing changes", async () => {
    const { service } = make();
    const original = await seed(service);

    await expect(
      service.correct(USER, { memoryId: original.id, newStatement: original.statement })
    ).rejects.toMatchObject({ code: "not-editable" });
  });

  it("throws not-found for a missing memory", async () => {
    const { service } = make();
    await expect(
      service.correct(USER, {
        memoryId: "00000000-0000-4000-8000-000000000001",
        newStatement: "x",
      })
    ).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("MemoryService.reject", () => {
  it("marks the memory rejected and keeps the correction chain", async () => {
    const { repo, service } = make();
    const original = await seed(service);

    const rejected = await service.reject(USER, { memoryId: original.id, reason: "Never mind" });

    expect(rejected.status).toBe("rejected");

    const list = await service.list(USER, { limit: 50 });
    expect(list).toHaveLength(0);

    const provenance = await service.provenance(USER, original.id);
    expect(provenance.corrections).toHaveLength(1);
    expect(provenance.corrections[0].statusAfter).toBe("rejected");
    expect(repo.auditLog.some((a) => a.action === "memory.reject")).toBe(true);
  });

  it("throws not-found for a missing memory", async () => {
    const { service } = make();
    await expect(
      service.reject(USER, { memoryId: "00000000-0000-4000-8000-000000000001" })
    ).rejects.toMatchObject({
      code: "not-found",
    });
  });
});

describe("MemoryService isolation", () => {
  it("hides one user's memories from another user", async () => {
    const { service } = make();
    const memory = await seed(service);

    const otherList = await service.list(OTHER, { limit: 50 });
    expect(otherList).toHaveLength(0);

    // Even with a valid id, the other user cannot correct it.
    await expect(
      service.correct(OTHER, {
        memoryId: memory.id,
        newStatement: "X",
      })
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("guards provenance to the owner", async () => {
    const { service } = make();
    const memory = await seed(service);
    await expect(service.provenance(OTHER, memory.id)).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("MemoryService pin + delete + export", () => {
  it("pins and unpins a memory", async () => {
    const { service } = make();
    const memory = await seed(service);

    const pinned = await service.setPinned(USER, { memoryId: memory.id }, true);
    expect(pinned.pinnedAt).not.toBeNull();

    const unpinned = await service.setPinned(USER, { memoryId: memory.id }, false);
    expect(unpinned.pinnedAt).toBeNull();
  });

  it("deletes a memory and it no longer appears", async () => {
    const { service } = make();
    const memory = await seed(service);

    await service.remove(USER, { memoryId: memory.id });

    const list = await service.list(USER, { limit: 50 });
    expect(list).toHaveLength(0);
  });

  it("export includes own memories and excludes other users'", async () => {
    const { service } = make();
    await seed(service, "User enjoys sourdough", "food");
    await seed(service, "User runs on Tuesdays", "routine");
    await service.create(OTHER, {
      statement: "Other's secret",
      category: "fact",
      notes: "",
      privacyScope: "private",
    });

    const bundle = await service.exportBundle(USER);
    expect(bundle.memories).toHaveLength(2);
    expect(bundle.memories.every((m) => m.userId === USER)).toBe(true);
    expect(typeof bundle.exportedAt).toBe("string");
  });

  it("export excludes deleted memories", async () => {
    const { service } = make();
    const memory = await seed(service);
    await service.remove(USER, { memoryId: memory.id });

    const bundle = await service.exportBundle(USER);
    expect(bundle.memories).toHaveLength(0);
  });
});

describe("MemoryService.list", () => {
  it("filters by query text without leaking other users' rows", async () => {
    const { service } = make();
    await seed(service, "User prefers dill pickles");
    await seed(service, "User dislikes pickled onions", "food");
    await service.create(OTHER, {
      statement: "dill is great",
      category: "fact",
      notes: "",
      privacyScope: "private",
    });

    const matches = await service.list(USER, { q: "pickle", limit: 50 });
    expect(matches.map((m) => m.statement).sort()).toEqual([
      "User dislikes pickled onions",
      "User prefers dill pickles",
    ]);
  });

  it("sorts by last confirmed descending by default", async () => {
    const { service } = make();
    const a = await seed(service, "Memory A");
    await new Promise((r) => setTimeout(r, 5));
    const b = await seed(service, "Memory B");

    const list = await service.list(USER, { limit: 50 });
    expect(list[0].id).toBe(b.id);
    expect(list[1].id).toBe(a.id);
  });

  it("limits results", async () => {
    const { service } = make();
    await seed(service, "One");
    await seed(service, "Two");
    await seed(service, "Three");

    const list = await service.list(USER, { limit: 2 });
    expect(list).toHaveLength(2);
  });
});
