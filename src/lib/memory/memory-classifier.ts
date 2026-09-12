import type { MemoryCategory } from "@/types/domain";

export type MemoryTier = "short_term" | "episodic" | "long_term";
export type MemoryDecisionSource =
  "explicit_remember" | "working_context" | "episode" | "inferred_fact";

export interface MemoryCandidate {
  id: string;
  tier: MemoryTier;
  statement: string;
  category: MemoryCategory;
  confidence: number;
  source: MemoryDecisionSource;
  reason: string;
  autoSave: boolean;
  createdAt: string;
}

export interface MemoryRejection {
  reason: string;
  input: string;
}

export interface MemoryAnalysis {
  candidates: MemoryCandidate[];
  rejected: MemoryRejection[];
}

const SECRET_PATTERN =
  /\b(password|passcode|api key|secret key|private key|seed phrase|social security|ssn|credit card|card number|cvv)\b/i;

const QUESTION_OR_COMMAND_PATTERN =
  /^(can you|could you|would you|will you|what|why|how|when|where|help me|let'?s|start|plan|set up)\b/i;

const EXPLICIT_REMEMBER_PATTERN =
  /\b(remember(?: that)?|don'?t forget(?: that)?|keep in mind(?: that)?|save this(?: as a memory)?|make a note(?: that)?)\b[:,]?\s*(.*)/i;

const MEMORY_QUERY_PATTERN =
  /\b(?:what|which|do|did|can|could|would)\b.{0,35}\byou remember\b|\bwhat do you know about me\b/i;

const LONG_TERM_PATTERN =
  /\b(i prefer|i (?:really )?like|i love|i hate|i don'?t like|my name is|i live|i work|my wife|my husband|my partner|my son|my daughter|my mom|my dad|my brother|my sister|i am allergic|i'm allergic|my goal is)\b/i;

const COMMUNICATION_STYLE_PATTERN =
  /\b(i want (?:you|him|solen) to (?:talk|respond|sound|act)|(?:you|he|solen) should (?:talk|respond|sound|act)|don'?t (?:talk|sound|respond)|stop (?:talking|sounding|responding)|keep (?:it|replies|responses) (?:short|casual|natural|direct)|short replies|natural replies|don'?t be (?:robotic|formal|stiff)|no therapist|no customer support|talk to me like)\b/i;

const SHORT_TERM_PATTERN =
  /\b(today|tonight|tomorrow|this week|this morning|this afternoon|this evening|need to|have to|supposed to|remind me|to-do|todo)\b/i;

const EPISODIC_PATTERN =
  /\b(yesterday|last night|last week|earlier today|this happened|i finished|i met|i went|we went|we finished|we met)\b/i;

const SCHEDULE_REQUEST_PATTERN =
  /\b(?:remind me|set|start|add)\b.{0,30}\b(?:reminder|timer)\b|\b(?:reminder|timer)\s+for\b/i;

const MAX_INFERRED_STATEMENT_LENGTH = 280;

function cleanStatement(input: string): string {
  const cleaned = input
    .replace(/^this\s*[:,-]?\s*/i, "")
    .replace(/^that\s+/i, "")
    .replace(/^to\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  const withCapital = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return /[.!?]$/.test(withCapital) ? withCapital : `${withCapital}.`;
}

function inferCategory(text: string): MemoryCategory {
  if (/\b(overwhelmed|stressed|exhausted|tired|rough day|anxious|angry|sad|cooked)\b/i.test(text)) {
    return "other";
  }
  if (/\b(allergic|allergy|medicine|medication|doctor|pain|health)\b/i.test(text)) return "health";
  if (/\b(food|eat|meal|dinner|lunch|breakfast|coffee|pizza|rice)\b/i.test(text)) return "food";
  if (/\b(prefer|like|love|hate|favorite|don'?t like)\b/i.test(text)) return "preference";
  if (COMMUNICATION_STYLE_PATTERN.test(text)) return "preference";
  if (/\b(every day|every morning|usually|routine|habit)\b/i.test(text)) return "routine";
  if (/\b(goal|want to|working toward|trying to)\b/i.test(text)) return "goal";
  if (/\b(wife|husband|partner|son|daughter|mom|dad|brother|sister|friend)\b/i.test(text)) {
    return "relationship";
  }
  if (/\b(work|job|client|project|coding|business)\b/i.test(text)) return "work";
  if (/\b(my name is|i am|i'm|i live)\b/i.test(text)) return "identity";
  return "fact";
}

function stableId(tier: MemoryTier, statement: string, source: MemoryDecisionSource): string {
  const raw = `${tier}:${source}:${statement.toLowerCase()}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  return `mem-${hash.toString(36)}`;
}

function candidate({
  tier,
  statement,
  source,
  confidence,
  reason,
  autoSave,
  now,
}: {
  tier: MemoryTier;
  statement: string;
  source: MemoryDecisionSource;
  confidence: number;
  reason: string;
  autoSave: boolean;
  now: Date;
}): MemoryCandidate {
  const cleaned = cleanStatement(statement);
  return {
    id: stableId(tier, cleaned, source),
    tier,
    statement: cleaned,
    category: inferCategory(cleaned),
    confidence,
    source,
    reason,
    autoSave,
    createdAt: now.toISOString(),
  };
}

function isTooVagueForMemory(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length < 12 || QUESTION_OR_COMMAND_PATTERN.test(trimmed);
}

export function classifyMemoryFromUserMessage(raw: string, now = new Date()): MemoryAnalysis {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return { candidates: [], rejected: [] };

  if (SECRET_PATTERN.test(text)) {
    return {
      candidates: [],
      rejected: [
        {
          input: text,
          reason: "Sensitive credentials and financial identifiers are not stored as memory.",
        },
      ],
    };
  }

  const explicit = MEMORY_QUERY_PATTERN.test(text) ? null : text.match(EXPLICIT_REMEMBER_PATTERN);
  if (explicit) {
    const statement = explicit[2]?.trim() || text;
    if (statement.length < 5) return { candidates: [], rejected: [] };
    return {
      candidates: [
        candidate({
          tier: "long_term",
          statement,
          source: "explicit_remember",
          confidence: 100,
          reason: "You explicitly said to remember this.",
          autoSave: true,
          now,
        }),
      ],
      rejected: [],
    };
  }

  if (isTooVagueForMemory(text)) return { candidates: [], rejected: [] };
  if (SCHEDULE_REQUEST_PATTERN.test(text)) return { candidates: [], rejected: [] };
  if (text.length > MAX_INFERRED_STATEMENT_LENGTH) return { candidates: [], rejected: [] };

  if (EPISODIC_PATTERN.test(text)) {
    return {
      candidates: [
        candidate({
          tier: "episodic",
          statement: text,
          source: "episode",
          confidence: 72,
          reason: "This sounds like something that happened, not a permanent fact.",
          autoSave: false,
          now,
        }),
      ],
      rejected: [],
    };
  }

  if (COMMUNICATION_STYLE_PATTERN.test(text)) {
    return {
      candidates: [
        candidate({
          tier: "long_term",
          statement: text,
          source: "inferred_fact",
          confidence: 86,
          reason: "This describes how Solen should communicate with you over time.",
          autoSave: true,
          now,
        }),
      ],
      rejected: [],
    };
  }

  if (LONG_TERM_PATTERN.test(text)) {
    return {
      candidates: [
        candidate({
          tier: "long_term",
          statement: text,
          source: "inferred_fact",
          confidence: 78,
          reason: "This looks durable enough to review as long-term memory.",
          autoSave: false,
          now,
        }),
      ],
      rejected: [],
    };
  }

  if (SHORT_TERM_PATTERN.test(text)) {
    return {
      candidates: [
        candidate({
          tier: "short_term",
          statement: text,
          source: "working_context",
          confidence: 64,
          reason: "This is useful right now, but may not belong in long-term memory.",
          autoSave: true,
          now,
        }),
      ],
      rejected: [],
    };
  }

  return { candidates: [], rejected: [] };
}
