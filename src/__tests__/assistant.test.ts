import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAssistantBudget, prepareAssistantInput } from "@/lib/ai/budget";
import { generateAssistantReply } from "@/lib/ai/assistant";
import { localAssistantFallback } from "@/lib/ai/fallback";
import { generateWithOpenAI } from "@/lib/ai/openai";
import { checkHourlyLimit, resetAssistantRateLimitsForTests } from "@/lib/ai/rate-limit";
import { resetBackendHealthForTests } from "@/lib/ai/backend-health";
import { buildSolenSystemPrompt } from "@/lib/ai/solen-persona";
import { assistantRequestSchema } from "@/lib/validation/assistant";

const responseCreateMock = vi.hoisted(() =>
  vi.fn(async () => ({
    output_text: "Yeah, I'm here. Let's talk it through.",
    usage: {
      input_tokens: 20,
      input_tokens_details: { cache_write_tokens: 0, cached_tokens: 0 },
      output_tokens: 12,
      output_tokens_details: { reasoning_tokens: 3 },
      total_tokens: 32,
    },
  }))
);

const ollamaMock = vi.hoisted(() =>
  vi.fn(async () => ({
    content: "Not much, man. What's up with you?",
    model: "llama3.2:latest",
    usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
  }))
);

vi.mock("openai", () => ({
  default: vi.fn(function MockOpenAI() {
    return {
      responses: {
        create: responseCreateMock,
      },
    };
  }),
}));

vi.mock("@/lib/ai/ollama", () => ({
  generateWithOllama: ollamaMock,
}));

const ORIGINAL_ENV = { ...process.env };
let costDir: string;

beforeEach(async () => {
  costDir = await mkdtemp(path.join(os.tmpdir(), "solen-assistant-cost-"));
  process.env.SOLEN_COST_STORE_DIR = costDir;
});

afterEach(async () => {
  process.env = { ...ORIGINAL_ENV };
  resetAssistantRateLimitsForTests();
  resetBackendHealthForTests();
  responseCreateMock.mockClear();
  ollamaMock.mockClear();
  await rm(costDir, { recursive: true, force: true });
});

describe("assistantRequestSchema", () => {
  it("accepts user and assistant messages", () => {
    const result = assistantRequestSchema.safeParse({
      conversationId: "00000000-0000-4000-8000-000000000001",
      localMemoryContext: ["Long-term: User prefers direct answers."],
      preferredProvider: "openrouter",
      preferredModel: "minimax/minimax-m3:free",
      messages: [
        { role: "user", content: "Help me organize today" },
        { role: "assistant", content: "Start with one priority." },
      ],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.preferredProvider).toBe("openrouter");
      expect(result.data.preferredModel).toBe("openrouter/free");
    }
  });

  it("rejects unknown roles and empty messages", () => {
    expect(
      assistantRequestSchema.safeParse({
        messages: [{ role: "system", content: "hidden" }],
      }).success
    ).toBe(false);

    expect(
      assistantRequestSchema.safeParse({
        messages: [{ role: "user", content: " " }],
      }).success
    ).toBe(false);
  });

  it("rejects a model that does not belong to the selected provider", () => {
    const result = assistantRequestSchema.safeParse({
      preferredProvider: "openrouter",
      preferredModel: "gpt-5.6-terra",
      messages: [{ role: "user", content: "Use the selected backend." }],
    });

    expect(result.success).toBe(false);
  });

  it("accepts the local provider and local model", () => {
    const localModels = [
      "llama3.2:latest",
      "qwen3:latest",
      "qwen2.5-coder:7b",
      "qwen3-vl:4b",
      "muse-glimmer:latest",
      "llava:latest",
      "joe-speedboat/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b",
    ];

    for (const preferredModel of localModels) {
      const result = assistantRequestSchema.safeParse({
        preferredProvider: "local",
        preferredModel,
        messages: [{ role: "user", content: "yo" }],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.preferredProvider).toBe("local");
        expect(result.data.preferredModel).toBe(preferredModel);
      }
    }
  });
});

describe("assistant budget", () => {
  it("uses bounded defaults", () => {
    const budget = getAssistantBudget();

    expect(budget.maxInputChars).toBe(8000);
    expect(budget.maxMessages).toBe(12);
    expect(budget.maxOutputTokens).toBe(450);
    expect(budget.requestsPerHour).toBe(20);
  });

  it("trims old messages and overlong input", () => {
    process.env.SOLEN_AI_MAX_MESSAGES = "2";
    process.env.SOLEN_AI_MAX_INPUT_CHARS = "1000";

    const prepared = prepareAssistantInput([
      { role: "user", content: "old" },
      { role: "assistant", content: "older" },
      { role: "user", content: "a".repeat(1200) },
    ]);

    expect(prepared.messages).toHaveLength(1);
    expect(prepared.messages[0].content).toHaveLength(1000);
    expect(prepared.trimmed).toBe(true);
  });
});

describe("assistant rate limit", () => {
  it("blocks after the configured hourly limit", () => {
    expect(checkHourlyLimit("user:1", 2, 1000).allowed).toBe(true);
    expect(checkHourlyLimit("user:1", 2, 1001).allowed).toBe(true);

    const blocked = checkHourlyLimit("user:1", 2, 1002);

    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("resets after one hour", () => {
    expect(checkHourlyLimit("user:1", 1, 1000).allowed).toBe(true);
    expect(checkHourlyLimit("user:1", 1, 1001).allowed).toBe(false);
    expect(checkHourlyLimit("user:1", 1, 1000 + 60 * 60 * 1000 + 1).allowed).toBe(true);
  });
});

describe("Solen persona and fallback", () => {
  it("does not require a provider call when provider access is disabled", async () => {
    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: "Help me organize today" }],
      providerAllowed: false,
    });

    expect(reply.mode).toBe("local-fallback");
    expect(reply.provider).toBe("local");
    expect(reply.model).toBe("deterministic");
  });

  it("falls back to real local model when OpenAI is selected without a server key", async () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;

    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: "Talk with me naturally." }],
      providerAllowed: true,
      preferredProvider: "openai",
    });

    expect(reply.provider).toBe("ollama");
    expect(reply.model).toBe("llama3.2:latest");
    expect(ollamaMock).toHaveBeenCalled();
  });

  it("routes casual local chat to the fast chat model", async () => {
    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: "yo what's up" }],
      providerAllowed: true,
      preferredProvider: "local",
      preferredModel: "llama3.2:latest",
    });

    expect(reply.provider).toBe("ollama");
    expect(reply.localModelRole).toBe("chat");
    expect(reply.content).toBe("Not much, man. What's up with you?");
    expect(ollamaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "llama3.2:latest",
      })
    );
  });

  it("routes local code and file work to the coding specialist", async () => {
    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: "Debug this TypeScript component error" }],
      providerAllowed: true,
      preferredProvider: "local",
      preferredModel: "llama3.2:latest",
    });

    expect(reply.provider).toBe("ollama");
    expect(reply.localModelRole).toBe("coding");
    expect(ollamaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "qwen2.5-coder:7b",
      })
    );
  });

  it("executes read-only file tools before the local model answers", async () => {
    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: "read the README" }],
      providerAllowed: true,
      preferredProvider: "local",
    });

    expect(reply.toolExecutions?.[0]).toMatchObject({
      name: "read_file",
      ok: true,
      input: { path: "README.md" },
    });
    expect(ollamaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        memoryContext: expect.arrayContaining([
          expect.stringContaining("Read-only tool result (read_file): Read README.md."),
        ]),
      })
    );
  });

  it("returns pending write proposals without applying them", async () => {
    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: 'create file tmp/assistant-proposal.txt with "draft"' }],
      providerAllowed: true,
      preferredProvider: "local",
    });

    expect(reply.writeProposal).toMatchObject({
      action: "create_file",
      path: "tmp/assistant-proposal.txt",
      content: "draft",
      status: "pending",
    });
    expect(ollamaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        memoryContext: expect.arrayContaining([
          expect.stringContaining("Pending write proposal"),
        ]),
      })
    );
  });

  it("does not let setup requests pretend unsupported capabilities were enabled", async () => {
    await generateAssistantReply({
      messages: [{ role: "user", content: "Set up voice mode." }],
      providerAllowed: true,
      preferredProvider: "local",
    });

    expect(ollamaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        memoryContext: expect.arrayContaining([
          expect.stringContaining("Capability setup request was not executed: voice mode"),
        ]),
      })
    );
  });

  it("uses OpenAI Responses when an OpenAI key is configured", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.OPENAI_MODEL = "gpt-5.6-terra";
    process.env.OPENAI_REASONING_EFFORT = "low";

    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: "This feels too robotic." }],
      providerAllowed: true,
      memoryContext: ["Long-term: User wants natural conversation."],
      preferredProvider: "openai",
      preferredModel: "gpt-5.6-sol",
    });

    expect(reply.mode).toBe("provider");
    expect(reply.provider).toBe("openai");
    expect(reply.model).toBe("gpt-5.6-sol");
    expect(reply.content).toBe("Yeah, I'm here. Let's talk it through.");
    expect(responseCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gpt-5.6-sol",
        input: [{ role: "user", content: "This feels too robotic." }],
        max_output_tokens: 450,
        reasoning: { effort: "low" },
      })
    );
  });

  it("skips a straight repeat call to a provider that just failed and goes to local fallback", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    responseCreateMock.mockRejectedValueOnce(new Error("OpenAI is down"));

    const first = await generateAssistantReply({
      messages: [{ role: "user", content: "Hey there." }],
      providerAllowed: true,
      preferredProvider: "openai",
    });
    expect(first.provider).toBe("ollama");
    expect(first.fallbackFrom).toBe("OpenAI is down");
    expect(responseCreateMock).toHaveBeenCalledTimes(1);

    const second = await generateAssistantReply({
      messages: [{ role: "user", content: "Hey again." }],
      providerAllowed: true,
      preferredProvider: "openai",
    });
    expect(second.provider).toBe("ollama");
    expect(second.fallbackFrom).toBe("OpenAI is down");
    // The cooldown means the second call never re-hits the provider that just failed.
    expect(responseCreateMock).toHaveBeenCalledTimes(1);
  });

  it("maps OpenAI response usage into Solen usage fields", async () => {
    const result = await generateWithOpenAI({
      messages: [{ role: "user", content: "Talk with me." }],
      maxOutputTokens: 200,
      env: {
        OPENAI_API_KEY: "sk-test",
        OPENAI_MODEL: "gpt-5.6-terra",
        OPENAI_REASONING_EFFORT: "low",
        OLLAMA_BASE_URL: "http://localhost:11434",
        OLLAMA_MODEL: "llama3.2:latest",
        OPENROUTER_MODEL: "openrouter/free",
        OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
        errors: [],
      },
    });

    expect(result.usage).toEqual({
      prompt_tokens: 20,
      completion_tokens: 12,
      total_tokens: 32,
    });
  });

  it("keeps tool capabilities permission-gated", () => {
    const prompt = buildSolenSystemPrompt("Brandon");

    expect(prompt).toContain("Brandon");
    expect(prompt).toContain("Talk like a real close friend");
    expect(prompt).toContain("Avoid default AI formatting");
    expect(prompt).toContain("do not claim you have read files");
    expect(prompt).toContain("do not roleplay success");
    expect(prompt).toContain("When tool results are present");
    expect(prompt).toContain("wait for explicit user approval");
  });

  it("defines Solen's natural conversational modes", () => {
    const prompt = buildSolenSystemPrompt();

    expect(prompt).toContain("The dominant trait is presence");
    expect(prompt).toContain("not relentlessly helpful");
    expect(prompt).toContain("Casual conversation gets casual short replies");
    expect(prompt).toContain("Emotional conversation gets presence and understanding before advice");
    expect(prompt).toContain("Sometimes the correct response to a casual greeting");
  });

  it("bans the customer-support and therapist phrases the user hates", () => {
    const prompt = buildSolenSystemPrompt();

    expect(prompt).toContain("how can I help you today");
    expect(prompt).toContain("I understand how you feel");
    expect(prompt).toContain("that sounds challenging");
    expect(prompt).toContain("let's explore that together");
    expect(prompt).toContain("remember, you've got this");
  });

  it("injects confirmed memory context into the provider prompt", () => {
    const prompt = buildSolenSystemPrompt("Brandon", ["User prefers direct answers."]);

    expect(prompt).toContain("Private memory context");
    expect(prompt).toContain("Use it quietly");
    expect(prompt).toContain("User prefers direct answers.");
  });

  it("responds to file requests without claiming file access", () => {
    const fallback = localAssistantFallback(
      [{ role: "user", content: "Can you read and write my files?" }],
      "not configured"
    );

    expect(fallback).toContain("read-only");
    expect(fallback).toContain("before anything gets written");
  });

  it("answers memory questions from local memory context", () => {
    const fallback = localAssistantFallback(
      [{ role: "user", content: "What do you remember about me?" }],
      "local mode",
      ["Long-term: User prefers direct answers."]
    );

    expect(fallback).toContain("saved locally in this browser");
    expect(fallback).toContain("User prefers direct answers.");
  });

  it("does not pretend local fallback is a generated Solen reply", () => {
    const fallback = localAssistantFallback(
      [{ role: "user", content: "I just want to talk for a minute." }],
      "local mode"
    );

    expect(fallback).toContain("local-only mode");
    expect(fallback).not.toContain("Next move:");
    expect(fallback).not.toContain("Talk to me like you normally would");
  });

  it("does not announce local memory context during ordinary replies", () => {
    const fallback = localAssistantFallback(
      [{ role: "user", content: "I just want to talk for a minute." }],
      "local mode",
      ["Short-term: User is overwhelmed today."]
    );

    expect(fallback).not.toContain("keeping this in mind");
    expect(fallback).not.toContain("User is overwhelmed today");
  });
});
