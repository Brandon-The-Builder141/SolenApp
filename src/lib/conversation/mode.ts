import type { AssistantMessage } from "@/lib/validation/assistant";

export type ConversationMode =
  | "casual"
  | "venting"
  | "planning"
  | "task"
  | "decision"
  | "brainstorming"
  | "question";

export interface ConversationModeAnalysis {
  mode: ConversationMode;
  confidence: number;
  instruction: string;
}

const CASUAL_PATTERN =
  /^(yo|hey|sup|what'?s up|whats up|what'?s good|what are you doing|wyd|how are you|you there)\b/i;
const VENTING_PATTERN =
  /\b(exhausted|tired|rough day|stressed|overwhelmed|pissed|angry|sad|depressed|anxious|spiral|cooked|burned out|burnt out|can'?t deal)\b/i;
const PLANNING_PATTERN =
  /\b(plan|schedule|organize|routine|roadmap|strategy|budget|meal plan|workout plan|break down)\b/i;
const TASK_PATTERN =
  /^(help me|can you|could you|please|make|build|write|fix|debug|check|review|find|set up|create)\b/i;
const DECISION_PATTERN = /\b(should i|which one|choose|decide|worth it|pros and cons|tradeoff)\b/i;
const BRAINSTORM_PATTERN =
  /\b(brainstorm|ideas|what if|come up with|think of|name ideas|options)\b/i;
const QUESTION_PATTERN = /^(what|why|how|when|where|who|is|are|do|does|did|can|could|would)\b/i;

const MODE_INSTRUCTIONS: Record<ConversationMode, string> = {
  casual:
    "Conversation mode: casual. Keep it natural and short, usually one relaxed line. Do not turn the greeting into a task.",
  venting:
    "Conversation mode: venting. Lead with presence and one grounded read of what is happening. Do not jump into therapy, motivation, or a full fix unless asked.",
  planning:
    "Conversation mode: planning. Be practical and structured, but start small. Ask one concrete constraint only if it changes the plan.",
  task: "Conversation mode: task. Help directly and keep momentum. Use steps only when they make the work clearer.",
  decision:
    "Conversation mode: decision. Give calm pushback, name the tradeoff, and help the user make the next sane choice.",
  brainstorming:
    "Conversation mode: brainstorming. Bring useful energy and options without rambling. Keep the ideas usable.",
  question:
    "Conversation mode: question. Answer directly first, then add only the context that matters.",
};

function latestUserMessage(messages: AssistantMessage[]): string {
  return [...messages].reverse().find((message) => message.role === "user")?.content.trim() ?? "";
}

export function analyzeConversationMode(messages: AssistantMessage[]): ConversationModeAnalysis {
  const text = latestUserMessage(messages);

  if (CASUAL_PATTERN.test(text)) {
    return { mode: "casual", confidence: 88, instruction: MODE_INSTRUCTIONS.casual };
  }

  if (VENTING_PATTERN.test(text)) {
    return { mode: "venting", confidence: 84, instruction: MODE_INSTRUCTIONS.venting };
  }

  if (DECISION_PATTERN.test(text)) {
    return { mode: "decision", confidence: 82, instruction: MODE_INSTRUCTIONS.decision };
  }

  if (BRAINSTORM_PATTERN.test(text)) {
    return { mode: "brainstorming", confidence: 82, instruction: MODE_INSTRUCTIONS.brainstorming };
  }

  if (PLANNING_PATTERN.test(text)) {
    return { mode: "planning", confidence: 80, instruction: MODE_INSTRUCTIONS.planning };
  }

  if (TASK_PATTERN.test(text)) {
    return { mode: "task", confidence: 78, instruction: MODE_INSTRUCTIONS.task };
  }

  if (QUESTION_PATTERN.test(text)) {
    return { mode: "question", confidence: 72, instruction: MODE_INSTRUCTIONS.question };
  }

  return { mode: "casual", confidence: 56, instruction: MODE_INSTRUCTIONS.casual };
}

export function conversationModeContext(messages: AssistantMessage[]): string {
  const analysis = analyzeConversationMode(messages);
  return analysis.instruction;
}
