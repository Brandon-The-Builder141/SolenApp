import { analyzeConversationMode } from "@/lib/conversation/mode";
import type { AssistantMessage } from "@/lib/validation/assistant";

export type LocalModelRole = "chat" | "reasoning" | "coding" | "vision" | "fallback";

export interface LocalModelRoute {
  role: LocalModelRole;
  model: string;
  reason: string;
}

const LOCAL_MODEL_BY_ROLE: Record<LocalModelRole, string> = {
  chat: "llama3.2:latest",
  reasoning: "qwen3:latest",
  coding: "qwen2.5-coder:7b",
  vision: "qwen3-vl:4b",
  fallback: "llama3.2:latest",
};

const CODING_OR_FILE_PATTERN =
  /\b(code|coding|repo|repository|typescript|javascript|react|next\.?js|component|api route|function|debug|bug|error|stack trace|terminal|powershell|write file|read file|edit file|folder|directory|script|test|lint|typecheck|build)\b/i;
const VISION_PATTERN =
  /\b(image|picture|photo|screenshot|screen shot|vision|visual|ui screenshot|look at this|what do you see|diagram|chart|ocr)\b/i;

function latestUserMessage(messages: AssistantMessage[]) {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}

export function routeLocalModel(messages: AssistantMessage[]): LocalModelRoute {
  const latest = latestUserMessage(messages);

  if (VISION_PATTERN.test(latest)) {
    return {
      role: "vision",
      model: LOCAL_MODEL_BY_ROLE.vision,
      reason: "latest message asks for visual or screenshot understanding",
    };
  }

  if (CODING_OR_FILE_PATTERN.test(latest)) {
    return {
      role: "coding",
      model: LOCAL_MODEL_BY_ROLE.coding,
      reason: "latest message asks for code, file, terminal, or repo work",
    };
  }

  const recentUserContext = messages.filter((message) => message.role === "user").slice(-3).map((message) => message.content).join(" ");
  if (/\b(withdrawal|detox|medical|medication|symptoms?|nausea|nauseated|hydration|dehydration|seizures?|nutrition)\b/i.test(recentUserContext)) {
    return { role: "reasoning", model: LOCAL_MODEL_BY_ROLE.reasoning,
      reason: "health context needs careful reasoning and proportionate safety guidance" };
  }

  const mode = analyzeConversationMode(messages).mode;
  if (mode === "planning" || mode === "decision" || mode === "brainstorming" || mode === "task") {
    return {
      role: "reasoning",
      model: LOCAL_MODEL_BY_ROLE.reasoning,
      reason: `conversation mode is ${mode}`,
    };
  }

  if (mode === "question") {
    return {
      role: "reasoning",
      model: LOCAL_MODEL_BY_ROLE.reasoning,
      reason: "direct question needs stronger local reasoning",
    };
  }

  return {
    role: "chat",
    model: LOCAL_MODEL_BY_ROLE.chat,
    reason: "casual conversation should stay fast and natural",
  };
}
