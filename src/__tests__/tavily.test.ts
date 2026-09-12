import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

async function importTavily() {
  vi.resetModules();
  return import("@/lib/search/tavily");
}

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("Tavily search", () => {
  it("fails closed without a configured key", async () => {
    delete process.env.TAVILY_API_KEY;
    const { searchWithTavily } = await importTavily();

    const result = await searchWithTavily("latest Next docs");

    expect(result).toMatchObject({
      ok: false,
      provider: "tavily",
      results: [],
      error: "TAVILY_API_KEY is not configured.",
    });
  });

  it("formats search results from Tavily", async () => {
    process.env.TAVILY_API_KEY = "tvly-test";
    const { searchWithTavily } = await importTavily();
    const fetchFn = vi.fn(async () =>
      Response.json({
        results: [
          {
            title: "Result",
            url: "https://example.com",
            content: "Useful search snippet",
          },
        ],
      })
    ) as unknown as typeof fetch;

    const result = await searchWithTavily("Solen", fetchFn);

    expect(result.ok).toBe(true);
    expect(result.results).toEqual([
      { title: "Result", url: "https://example.com", content: "Useful search snippet" },
    ]);
    expect(fetchFn).toHaveBeenCalledWith(
      "https://api.tavily.com/search",
      expect.objectContaining({ method: "POST" })
    );
  });
});
