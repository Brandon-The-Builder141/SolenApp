import { describe, expect, it } from "vitest";
import {
  createMemorySchema,
  correctMemorySchema,
  rejectMemorySchema,
  searchMemorySchema,
} from "@/lib/validation/memory";

describe("createMemorySchema", () => {
  it("accepts a valid memory and applies defaults", () => {
    const result = createMemorySchema.safeParse({
      statement: "User prefers one-step cooking guidance while cooking",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.category).toBe("fact");
      expect(result.data.privacyScope).toBe("private");
    }
  });

  it("rejects a blank statement", () => {
    expect(createMemorySchema.safeParse({ statement: "   " }).success).toBe(false);
  });

  it("rejects an unknown category", () => {
    const result = createMemorySchema.safeParse({ statement: "x", category: "nonsense" });
    expect(result.success).toBe(false);
  });

  it("rejects an over-long statement", () => {
    const result = createMemorySchema.safeParse({ statement: "a".repeat(1001) });
    expect(result.success).toBe(false);
  });

  it("accepts explicit category and privacy scope", () => {
    const result = createMemorySchema.safeParse({
      statement: "Meals: user dislikes cilantro",
      category: "food",
      privacyScope: "household_shared",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.category).toBe("food");
      expect(result.data.privacyScope).toBe("household_shared");
    }
  });
});

describe("correctMemorySchema", () => {
  it("accepts a valid correction", () => {
    const result = correctMemorySchema.safeParse({
      memoryId: "0f8fad5b-d9cb-469f-a165-70867728950e",
      newStatement: "User now prefers instant rice",
    });
    expect(result.success).toBe(true);
  });

  it("rejects a non-uuid memory id", () => {
    const result = correctMemorySchema.safeParse({ memoryId: "123", newStatement: "x" });
    expect(result.success).toBe(false);
  });

  it("rejects an empty replacement statement", () => {
    const result = correctMemorySchema.safeParse({
      memoryId: "0f8fad5b-d9cb-469f-a165-70867728950e",
      newStatement: "",
    });
    expect(result.success).toBe(false);
  });
});

describe("rejectMemorySchema", () => {
  it("accepts rejection with reason", () => {
    const result = rejectMemorySchema.safeParse({
      memoryId: "0f8fad5b-d9cb-469f-a165-70867728950e",
      reason: "That changed last month",
    });
    expect(result.success).toBe(true);
  });

  it("accepts rejection without a reason", () => {
    const result = rejectMemorySchema.safeParse({
      memoryId: "0f8fad5b-d9cb-469f-a165-70867728950e",
    });
    expect(result.success).toBe(true);
  });
});

describe("searchMemorySchema", () => {
  it("applies a sane default limit", () => {
    const result = searchMemorySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.limit).toBe(50);
    }
  });

  it("caps the result limit", () => {
    expect(searchMemorySchema.safeParse({ limit: 500 }).success).toBe(false);
  });
});
