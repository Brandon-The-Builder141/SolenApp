import { describe, expect, it } from "vitest";
import { onboardingSchema, signInSchema, signUpSchema } from "@/lib/validation/auth";

describe("signInSchema", () => {
  it("accepts a valid sign-in", () => {
    expect(signInSchema.safeParse({ email: "mara@example.com", password: "hunter2" }).success).toBe(
      true
    );
  });

  it("normalizes email to lowercase", () => {
    const result = signInSchema.safeParse({ email: "Mara@Example.COM", password: "hunter2" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("mara@example.com");
    }
  });

  it("rejects an invalid email", () => {
    expect(signInSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
  });

  it("rejects a missing password", () => {
    expect(signInSchema.safeParse({ email: "m@x.com", password: "" }).success).toBe(false);
  });
});

describe("signUpSchema", () => {
  it("requires at least 8 characters for the password", () => {
    expect(
      signUpSchema.safeParse({ email: "m@x.com", password: "short", displayName: "Mara" }).success
    ).toBe(false);
  });

  it("requires a display name", () => {
    expect(
      signUpSchema.safeParse({ email: "m@x.com", password: "longenough", displayName: "" }).success
    ).toBe(false);
  });

  it("caps the display name length", () => {
    expect(
      signUpSchema.safeParse({
        email: "m@x.com",
        password: "longenough",
        displayName: "a".repeat(41),
      }).success
    ).toBe(false);
  });
});

describe("onboardingSchema", () => {
  it("rejects a blank name", () => {
    expect(onboardingSchema.safeParse({ displayName: "   " }).success).toBe(false);
  });

  it("accepts and trims a normal name", () => {
    const result = onboardingSchema.safeParse({ displayName: "  Mara  " });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.displayName).toBe("Mara");
    }
  });
});
