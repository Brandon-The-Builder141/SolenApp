import { describe, expect, it } from "vitest";
import { routeLocalModel } from "@/lib/ai/local-orchestrator";

describe("local model orchestrator", () => {
  it("keeps health follow-ups on reasoning even when the latest message is casual", () => {
    expect(routeLocalModel([{ role: "user", content: "My brother is in withdrawal" },
      { role: "assistant", content: "What substance?" }, { role: "user", content: "What can he eat bro?" }]).model).toBe("qwen3:latest");
  });
  it("keeps casual chat on the fast local chat model", () => {
    const route = routeLocalModel([{ role: "user", content: "yo what's up" }]);

    expect(route.role).toBe("chat");
    expect(route.model).toBe("llama3.2:latest");
  });

  it("routes planning and decisions to the reasoning model", () => {
    const route = routeLocalModel([{ role: "user", content: "Help me plan my week" }]);

    expect(route.role).toBe("reasoning");
    expect(route.model).toBe("qwen3:latest");
  });

  it("routes code and file work to the coding model", () => {
    const route = routeLocalModel([{ role: "user", content: "Debug this React component error" }]);

    expect(route.role).toBe("coding");
    expect(route.model).toBe("qwen2.5-coder:7b");
  });

  it("routes screenshots and visual questions to the vision model", () => {
    const route = routeLocalModel([{ role: "user", content: "Look at this screenshot" }]);

    expect(route.role).toBe("vision");
    expect(route.model).toBe("qwen3-vl:4b");
  });
});
