import { readServerEnv } from "@/lib/env";

export interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
}

export interface TavilySearchResponse {
  ok: boolean;
  provider: "tavily";
  results: TavilySearchResult[];
  error?: string;
}

const MAX_RESULTS = 5;
const MAX_CONTENT_CHARS = 1200;

export async function searchWithTavily(
  query: string,
  fetchFn: typeof fetch = fetch
): Promise<TavilySearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { ok: false, provider: "tavily", results: [], error: "Search query is empty." };
  }

  const env = readServerEnv();
  if (!env?.TAVILY_API_KEY) {
    return { ok: false, provider: "tavily", results: [], error: "TAVILY_API_KEY is not configured." };
  }

  try {
    const response = await fetchFn("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: env.TAVILY_API_KEY,
        query: trimmed,
        max_results: MAX_RESULTS,
        search_depth: "basic",
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        provider: "tavily",
        results: [],
        error: `Tavily returned ${response.status}.`,
      };
    }

    const data = (await response.json()) as { results?: TavilySearchResult[] };
    return {
      ok: true,
      provider: "tavily",
      results: (data.results ?? []).slice(0, MAX_RESULTS).map((result) => ({
        title: result.title ?? "",
        url: result.url ?? "",
        content: (result.content ?? "").slice(0, MAX_CONTENT_CHARS),
      })),
    };
  } catch (error) {
    return {
      ok: false,
      provider: "tavily",
      results: [],
      error: error instanceof Error ? error.message : "Tavily search failed.",
    };
  }
}
