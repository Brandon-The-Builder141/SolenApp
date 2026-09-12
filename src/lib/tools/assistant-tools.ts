import { searchWithTavily } from "@/lib/search/tavily";
import {
  cancelLocalSchedule,
  createLocalSchedule,
  fireDueLocalSchedules,
  formatScheduleForPrompt,
  listLocalSchedules,
} from "@/lib/scheduling/local-store";
import { RECURRENCES, type Recurrence } from "@/lib/scheduling/local-calendar";
import type { AssistantMessage } from "@/lib/validation/assistant";
import type { ToolExecution } from "@/lib/tools/read-only-files";

export type AssistantToolIntent =
  | { name: "web_search"; query: string }
  | { name: "schedule_add"; title: string; when: string; recurrence?: Recurrence }
  | { name: "schedule_list" }
  | { name: "schedule_cancel"; target: string }
  | { name: "schedule_fire_due" };

function latestUserMessage(messages: AssistantMessage[]) {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}

function quotedText(text: string) {
  return text.match(/["'`]([\s\S]+?)["'`]/)?.[1]?.trim();
}

export function detectAssistantToolIntent(
  messages: AssistantMessage[]
): AssistantToolIntent | null {
  const latest = normalizeReminderTime(latestUserMessage(messages));
  const lowered = latest.toLowerCase();
  if (/\b(?:don't|do not|never)\s+(?:remind|set|start|add|schedule)/i.test(latest)) return null;

  const timer = latest.match(
    /\b(?:set|start)\s+(?:me\s+)?(?:a\s+)?(?:timer\s+for\s+(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?)|(\d+(?:\.\d+)?)[\s-]*(minutes?|mins?|hours?|hrs?)\s+timer)\b(?:\s+(?:for|called|named)\s+(.+?))?[.!?]*$/i
  );
  if (timer) {
    const when = `${timer[1] || timer[3]} ${timer[2] || timer[4]}`;
    const title = timer[5]?.replace(/[.!?]+$/, "").trim() || `${when} timer`;
    return { name: "schedule_add", title, when };
  }

  if (
    !/\b(?:don't|do not|never)\s+(?:remind|set|add|schedule)/i.test(latest) &&
    /\b(?:remind me|(?:set|add|need|want)(?: me)? a reminder)\b/i.test(latest)
  ) {
    const when = extractWhen(latest);
    const title = extractScheduleTitle(latest, when);
    if (when && title)
      return { name: "schedule_add", title, when, recurrence: extractRecurrence(latest) };
  }

  if (mentionsLocalFiles(lowered)) return null;

  const searchMatch = latest.match(
    /\b(?:web search|search(?: the)? web|look up|find online|google)\s+(?:for\s+)?(.+)/i
  );
  if (searchMatch) {
    return { name: "web_search", query: cleanSearchQuery(searchMatch[1]) };
  }

  if (/\b(latest|current|today'?s|recent|up to date|outdated|news)\b/i.test(latest)) {
    const directQuestion = latest.match(
      /\b(?:what(?:'s| is)|who(?:'s| is)|when(?:'s| is)|where(?:'s| is)|how)\b/i
    );
    if (directQuestion && !mentionsScheduling(lowered)) {
      return { name: "web_search", query: cleanSearchQuery(latest) };
    }
  }

  if (/\b(what|what'?s|what is|list|show)\b/i.test(latest) && mentionsScheduling(lowered)) {
    return { name: "schedule_list" };
  }

  const cancelMatch = latest.match(
    /\b(?:cancel|delete|remove)\s+(?:the\s+)?(?:reminder|schedule|timer|event)?\s*(.+)?/i
  );
  if (cancelMatch && mentionsScheduling(lowered)) {
    return { name: "schedule_cancel", target: (cancelMatch[1] || quotedText(latest) || "").trim() };
  }

  if (/\b(remind me|schedule|set a reminder|add a reminder)\b/i.test(latest)) {
    const when = extractWhen(latest);
    const title = extractScheduleTitle(latest, when);
    if (when && title)
      return { name: "schedule_add", title, when, recurrence: extractRecurrence(latest) };
  }

  if (
    /\b(check|fire|run)\b/i.test(latest) &&
    /\b(due reminders?|schedule tick|scheduler)\b/i.test(latest)
  ) {
    return { name: "schedule_fire_due" };
  }

  return null;
}

function mentionsLocalFiles(text: string) {
  return /\b(files?|folders?|workspace|repo|repository|codebase|readme|\.tsx|\.ts|\.md|\.json|\.css)\b/i.test(
    text
  );
}

function mentionsScheduling(text: string) {
  return /\b(reminders?|scheduled|schedule|calendar|timer|timers|event|events)\b/i.test(text);
}

export async function executeAssistantTool(intent: AssistantToolIntent): Promise<ToolExecution> {
  if (intent.name === "web_search") {
    const result = await searchWithTavily(intent.query);
    return {
      name: intent.name,
      input: { query: intent.query },
      ok: result.ok,
      summary: result.ok
        ? `Found ${result.results.length} Tavily result${result.results.length === 1 ? "" : "s"}.`
        : (result.error ?? "Search failed."),
      content: result.results
        .map(
          (item, index) =>
            `[${index + 1}] ${item.title}\nURL: ${item.url}\nSnippet: ${item.content}`
        )
        .join("\n\n"),
    };
  }

  if (intent.name === "schedule_add") {
    const item = await createLocalSchedule(intent);
    return {
      name: intent.name,
      input: { title: intent.title, when: intent.when, recurrence: intent.recurrence ?? "once" },
      ok: true,
      summary: `Scheduled ${formatScheduleForPrompt(item)}.`,
      content: formatScheduleForPrompt(item),
    };
  }

  if (intent.name === "schedule_list") {
    const items = await listLocalSchedules();
    return {
      name: intent.name,
      input: {},
      ok: true,
      summary: items.length
        ? `Found ${items.length} active schedule item${items.length === 1 ? "" : "s"}.`
        : "Nothing scheduled.",
      content: items.map(formatScheduleForPrompt).join("\n") || "Nothing scheduled.",
    };
  }

  if (intent.name === "schedule_cancel") {
    if (!intent.target) throw new Error("Tell me which reminder to cancel.");
    const item = await cancelLocalSchedule(intent.target);
    return {
      name: intent.name,
      input: { target: intent.target },
      ok: true,
      summary: `Cancelled ${item.title}.`,
      content: formatScheduleForPrompt(item),
    };
  }

  const result = await fireDueLocalSchedules();
  return {
    name: intent.name,
    input: {},
    ok: true,
    summary: result.fired.length
      ? `Fired ${result.fired.length} due reminder${result.fired.length === 1 ? "" : "s"}.`
      : "No reminders were due.",
    content: result.fired.map(formatScheduleForPrompt).join("\n") || "No reminders were due.",
  };
}

function extractWhen(text: string) {
  const quoted = quotedText(text);
  if (quoted && /(?:^\+?\d|^\d{4}-\d{2}-\d{2})/.test(quoted)) return quoted;

  const relative = text.match(
    /\b(?:in|for|at|on)\s+(\+?\d+(?:\.\d+)?\s*(?:m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks))\b/i
  );
  if (relative) return relative[1];

  const iso = text.match(/\b(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?)\b/);
  if (iso) return iso[1];

  return null;
}

function normalizeReminderTime(text: string) {
  const amounts: Record<string, string> = {
    a: "1",
    an: "1",
    one: "1",
    two: "2",
    three: "3",
    four: "4",
    five: "5",
    six: "6",
    seven: "7",
    eight: "8",
    nine: "9",
    ten: "10",
    half: "0.5",
  };
  return text.replace(
    /\b(in|for)\s+(a|an|one|two|three|four|five|six|seven|eight|nine|ten|half)(?:\s+an?)?\s+(minutes?|hours?|days?|weeks?)\b/gi,
    (_, prefix: string, amount: string, unit: string) => `${prefix} ${amounts[amount.toLowerCase()]} ${unit}`
  );
}

function extractScheduleTitle(text: string, when: string | null) {
  const quoted = quotedText(text);
  if (quoted && quoted !== when) return quoted;

  let title = text
    .replace(
      /^.*?\b(?:remind me|(?:set|add|need|want)(?: me)? a reminder)\s*/i,
      ""
    )
    .replace(/^schedule\s+/i, "")
    .replace(
      /\b(?:in|for|at|on)\s+\+?\d+(?:\.\d+)?\s*(?:m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)\b/i,
      ""
    )
    .replace(/\b\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\b/i, "")
    .trim();

  title = title.replace(/^(?:to|for)\s+/i, "").replace(/[?.!,]+$/, "").trim();
  return title || "Reminder";
}

function extractRecurrence(text: string): Recurrence | undefined {
  const lowered = text.toLowerCase();
  return RECURRENCES.find((recurrence) => recurrence !== "once" && lowered.includes(recurrence));
}

function cleanSearchQuery(query: string) {
  return query
    .replace(/[?.!,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
