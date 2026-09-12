"use client";

import {
  Check,
  Clock3,
  Download,
  FolderOpen,
  Maximize2,
  Mic2,
  Minus,
  Search,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useState, useCallback, useRef, useEffect } from "react";
import { Orb, type OrbState } from "@/components/orb/orb";
import { ChatInput } from "@/components/chat/chat-input";
import { useAiModelPreference } from "@/components/settings/ai-model-switcher";
import { Button } from "@/components/ui/button";
import { classifyMemoryFromUserMessage } from "@/lib/memory/memory-classifier";
import { conversationModeContext } from "@/lib/conversation/mode";
import {
  LOCAL_CHAT_STORAGE_KEY,
  LOCAL_CONVERSATION_STORAGE_KEY,
  LOCAL_DOCK_POSITION_STORAGE_KEY,
  LOCAL_MEMORY_STORAGE_KEY,
  LOCAL_VOICE_REPLIES_STORAGE_KEY,
  localMemoryContext,
  mergeMemoryCandidates,
  parseLocalMemoryItems,
  type LocalMemoryItem,
} from "@/lib/memory/local-store";
import { assistantRequestMessages, type AssistantMessage } from "@/lib/validation/assistant";

interface AssistantApiResponse {
  content?: string;
  mode?: "provider" | "local-fallback" | "tool";
  provider?: "openai" | "openrouter" | "ollama" | "local";
  model?: string;
  error?: string;
  conversationId?: string | null;
  persisted?: boolean;
  memoryContextCount?: number;
  memoryItems?: LocalMemoryItem[];
  fallbackFrom?: string;
  localModelRole?: "chat" | "reasoning" | "coding" | "vision" | "fallback";
  toolExecutions?: {
    name: string;
    input: Record<string, string | number | boolean>;
    ok: boolean;
    summary: string;
    content: string;
  }[];
  writeProposal?: {
    id: string;
    action: "create_file" | "replace_file" | "delete_path" | "move_path" | "replace_text";
    path: string;
    content: string;
    destinationPath?: string;
    find?: string;
    replace?: string;
    status: "pending";
    summary: string;
    createdAt: string;
  };
  rateLimit?: {
    remaining: number;
    resetAt: string | null;
  };
}

type PendingWriteProposal = NonNullable<AssistantApiResponse["writeProposal"]>;
type ToolReceipt = NonNullable<AssistantApiResponse["toolExecutions"]>[number];
type ChatMessage = AssistantMessage & {
  toolReceipts?: ToolReceipt[];
  writeProposalReceipt?: {
    path: string;
    summary: string;
  };
};

function writeProposalActionLabel(proposal: PendingWriteProposal) {
  if (proposal.action === "create_file") return "Create";
  if (proposal.action === "replace_file") return "Replace";
  if (proposal.action === "delete_path") return "Delete";
  if (proposal.action === "move_path") return "Move";
  return "Patch";
}

function writeProposalPreview(proposal: PendingWriteProposal) {
  if (proposal.action === "move_path") {
    return `${proposal.path}\n-> ${proposal.destinationPath ?? "missing destination"}`;
  }
  if (proposal.action === "delete_path") {
    return `Delete ${proposal.path}`;
  }
  if (proposal.action === "replace_text") {
    return `Find:\n${proposal.find ?? ""}\n\nReplace with:\n${proposal.replace ?? ""}`;
  }
  return proposal.content || "No content was provided.";
}

function toolStatusLabel(toolName: string) {
  if (toolName === "web_search") return "Searched Tavily";
  if (toolName === "schedule_add") return "Added reminder";
  if (toolName === "schedule_list") return "Checked reminders";
  if (toolName === "schedule_cancel") return "Cancelled reminder";
  if (toolName === "schedule_fire_due") return "Checked due reminders";
  if (toolName === "memory_save") return "Saved memory";
  if (toolName === "memory_list") return "Checked memory";
  return "Used tool";
}

function toolReceiptLabel(toolName: string) {
  if (toolName === "web_search") return "Tavily search";
  if (toolName === "schedule_add") return "Reminder added";
  if (toolName === "schedule_list") return "Reminders checked";
  if (toolName === "schedule_cancel") return "Reminder cancelled";
  if (toolName === "schedule_fire_due") return "Due reminders checked";
  if (toolName === "list_directory") return "Folder listed";
  if (toolName === "read_file") return "File read";
  if (toolName === "search_files") return "Files searched";
  return "Tool used";
}

function toolReceiptInput(input: ToolReceipt["input"]) {
  const entries = Object.entries(input).filter(([, value]) => value !== "" && value !== undefined);
  if (entries.length === 0) return null;
  return entries.map(([key, value]) => `${key}: ${String(value)}`).join(" · ");
}

function normalizeReminderLanguage(text: string) {
  return text
    .replace(/\bMissed reminder caught up:/gi, "Reminder caught up:")
    .replace(/\bMissed reminder:/gi, "Reminder caught up:");
}

interface FileToolResult {
  name: "list_directory" | "read_file" | "search_files";
  input: Record<string, string | number | boolean>;
  ok: boolean;
  summary: string;
  content: string;
}

interface ConversationHistoryResponse {
  persisted?: boolean;
  conversationId?: string | null;
  messages?: ChatMessage[];
  error?: string;
}

interface ScheduleNotificationsResponse {
  notifications?: {
    id: string;
    scheduleId: string;
    title: string;
    summary: string;
    recurrence: string;
    firedAtMs: number;
    readAtMs: number | null;
  }[];
}

const CAPABILITIES = [
  { label: "Files", icon: FolderOpen, note: "Files are approval-gated." },
  { label: "Voice", icon: Mic2, note: "Voice input is on the mic button." },
  { label: "Timers", icon: Clock3, note: "Timers come after chat and memory are locked in." },
  {
    label: "Memory",
    icon: ShieldCheck,
    note: "Memory is local and quiet unless you open the Memory tab.",
  },
];

function isLegacySetupMessage(message: AssistantMessage) {
  const content = message.content.trim();
  if (
    content === "Set up safe file mode." ||
    content === "Set up voice mode." ||
    content === "Set up reliable timers." ||
    content === "Explain how your memory should decide what to keep."
  ) {
    return true;
  }

  return (
    message.role === "assistant" &&
    (content.startsWith("Safe file mode?") ||
      content.startsWith("Voice mode?") ||
      content.includes("What’s the folder name?") ||
      content.includes("What's the folder name?") ||
      content.includes("What’s the voice name?") ||
      content.includes("What's the voice name?"))
  );
}

function initialMessages(): ChatMessage[] {
  if (typeof window === "undefined") return [];

  try {
    const saved = window.localStorage.getItem(LOCAL_CHAT_STORAGE_KEY);
    if (!saved) return [];

    const parsed = JSON.parse(saved) as ChatMessage[];
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (message): message is ChatMessage =>
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        message.content.trim().length > 0 &&
        !message.content.includes("Talk to me like you normally would") &&
        !isLegacySetupMessage(message)
    );
  } catch {
    window.localStorage.removeItem(LOCAL_CHAT_STORAGE_KEY);
    return [];
  }
}

function initialDockPosition() {
  if (typeof window === "undefined") return { x: 24, y: 24 };

  try {
    const saved = window.localStorage.getItem(LOCAL_DOCK_POSITION_STORAGE_KEY);
    if (!saved) return { x: 24, y: 24 };

    const parsed = JSON.parse(saved) as { x?: number; y?: number };
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") {
      return { x: 24, y: 24 };
    }

    return {
      x: Math.max(8, Math.min(parsed.x, window.innerWidth - 88)),
      y: Math.max(8, Math.min(parsed.y, window.innerHeight - 88)),
    };
  } catch {
    window.localStorage.removeItem(LOCAL_DOCK_POSITION_STORAGE_KEY);
    return { x: 24, y: 24 };
  }
}

function initialLocalMemoryItems(): LocalMemoryItem[] {
  if (typeof window === "undefined") return [];

  try {
    return parseLocalMemoryItems(window.localStorage.getItem(LOCAL_MEMORY_STORAGE_KEY));
  } catch {
    window.localStorage.removeItem(LOCAL_MEMORY_STORAGE_KEY);
    return [];
  }
}

function initialConversationId(): string | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage.getItem(LOCAL_CONVERSATION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function initialVoiceReplies(): boolean {
  if (typeof window === "undefined") return true;

  try {
    const saved = window.localStorage.getItem(LOCAL_VOICE_REPLIES_STORAGE_KEY);
    return saved === null ? true : saved === "true";
  } catch {
    return true;
  }
}

/** Interactive assistant view — orb, greeting, suggestions, and chat input. */
export function ChatView() {
  const [aiPreference] = useAiModelPreference();
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [memoryItems, setMemoryItems] = useState<LocalMemoryItem[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [voiceReplies, setVoiceReplies] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const voiceNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function stopSpeaking() {
    if (voiceNoticeTimer.current) clearTimeout(voiceNoticeTimer.current);
    utteranceRef.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
    setVoiceNote(null);
    transitionTo("idle");
  }

  useEffect(
    () => () => {
      utteranceRef.current = null;
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    []
  );
  const [pendingWriteProposal, setPendingWriteProposal] = useState<PendingWriteProposal | null>(
    null
  );
  const [filePanelOpen, setFilePanelOpen] = useState(false);
  const [filePath, setFilePath] = useState(".");
  const [fileQuery, setFileQuery] = useState("");
  const [fileResult, setFileResult] = useState<FileToolResult | null>(null);
  const [fileToolPending, setFileToolPending] = useState(false);
  const [pending, setPending] = useState(false);
  const [writeProposalPending, setWriteProposalPending] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [dockPosition, setDockPosition] = useState({ x: 24, y: 24 });
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const localStorageHydratedRef = useRef(false);

  const transitionTo = useCallback((state: OrbState, durationMs?: number) => {
    setOrbState(state);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (durationMs) {
      timeoutRef.current = setTimeout(() => setOrbState("idle"), durationMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      const cachedMemories = initialLocalMemoryItems();
      setMessages(initialMessages());
      setConversationId(initialConversationId());
      setMemoryItems(cachedMemories);
      setVoiceReplies(initialVoiceReplies());
      setDockPosition(initialDockPosition());
      localStorageHydratedRef.current = true;

      void fetch("/api/memory/local", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operation: "sync", items: cachedMemories }),
      })
        .then(async (response) => {
          if (!response.ok) return;
          const data = (await response.json()) as { items?: unknown };
          const persisted = parseLocalMemoryItems(JSON.stringify(data.items ?? []));
          if (!cancelled) setMemoryItems(persisted);
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!localStorageHydratedRef.current) return;
    window.localStorage.setItem(LOCAL_CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-60)));
  }, [messages]);

  useEffect(() => {
    let cancelled = false;

    async function loadPersistedConversation() {
      const response = await fetch("/api/conversations/current").catch(() => null);
      if (!response?.ok) return;

      const data = (await response.json().catch(() => ({}))) as ConversationHistoryResponse;
      if (cancelled || !data.persisted) return;

      if (data.conversationId) {
        setConversationId(data.conversationId);
        window.localStorage.setItem(LOCAL_CONVERSATION_STORAGE_KEY, data.conversationId);
      }
      if (Array.isArray(data.messages) && data.messages.length > 0) {
        setMessages((current) =>
          current.length === 0
            ? data.messages!.filter((message) => !isLegacySetupMessage(message))
            : current
        );
      }
    }

    void loadPersistedConversation();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!localStorageHydratedRef.current) return;
    window.localStorage.setItem(LOCAL_MEMORY_STORAGE_KEY, JSON.stringify(memoryItems));
  }, [memoryItems]);

  useEffect(() => {
    if (!localStorageHydratedRef.current) return;
    window.localStorage.setItem(LOCAL_VOICE_REPLIES_STORAGE_KEY, String(voiceReplies));
    if (!voiceReplies && "speechSynthesis" in window) {
      utteranceRef.current = null;
      window.speechSynthesis.cancel();
    }
  }, [voiceReplies]);

  useEffect(() => {
    let cancelled = false;

    function showFiredReminders(fired: { title: string }[], missed = false) {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content:
            fired.length === 1
              ? `Reminder: ${fired[0].title}`
              : `Reminders:\n${fired.map((item) => `- ${item.title}`).join("\n")}`,
          toolReceipts: [
            {
              name: "schedule_fire_due",
              input: {},
              ok: true,
              summary:
                fired.length === 1
                  ? missed
                    ? `Reminder caught up: ${fired[0].title}.`
                    : `Reminder fired: ${fired[0].title}.`
                  : missed
                    ? `${fired.length} reminders caught up.`
                    : `${fired.length} reminders fired.`,
              content: fired.map((item) => item.title).join("\n"),
            },
          ],
        },
      ]);
      setStatusNote(
        fired.length === 1
          ? missed
            ? `Reminder caught up: ${fired[0].title}`
            : `Reminder fired: ${fired[0].title}`
          : missed
            ? `${fired.length} reminders caught up.`
            : `${fired.length} reminders fired.`
      );
      transitionTo("happy", 1800);
    }

    function showAutonomyMessages(messages: { topic: string; content: string }[]) {
      setMessages((current) => [
        ...current,
        ...messages.map((message) => ({
          role: "assistant" as const,
          content: message.content,
          toolReceipts: [
            {
              name: "autonomy_proactive_message",
              input: { topic: message.topic },
              ok: true,
              summary: `Reached out about ${message.topic}.`,
              content: message.content,
            },
          ],
        })),
      ]);
      setStatusNote(
        messages.length === 1
          ? `Solen reached out about ${messages[0].topic}.`
          : `Solen reached out about ${messages.length} things.`
      );
      transitionTo("talking", 1800);
    }

    async function drainAutonomyMessages() {
      const response = await fetch("/api/autonomy/notifications", { method: "POST" }).catch(
        () => null
      );
      if (!response?.ok || cancelled) return;

      const data = (await response.json().catch(() => ({}))) as {
        messages?: { topic: string; content: string }[];
      };
      const messages = data.messages ?? [];
      if (messages.length === 0) return;

      if (!cancelled) showAutonomyMessages(messages);
    }

    async function drainScheduleNotifications() {
      const response = await fetch("/api/schedules/notifications", { method: "POST" }).catch(
        () => null
      );
      if (!response?.ok || cancelled) return;

      const data = (await response.json().catch(() => ({}))) as ScheduleNotificationsResponse;
      const notifications = data.notifications ?? [];
      if (notifications.length === 0) return;

      if (!cancelled) showFiredReminders(notifications);
    }

    async function tickSchedules() {
      const response = await fetch("/api/schedules/tick", { method: "POST" }).catch(() => null);
      if (!response?.ok || cancelled) return;

      await drainScheduleNotifications();
    }

    // Electron polls this same endpoint every 3 minutes for tray-only presence;
    // the web app runs the identical cadence so autonomy works without the desktop wrapper.
    async function tickAutonomy() {
      const response = await fetch("/api/autonomy/tick", { method: "POST" }).catch(() => null);
      if (!response?.ok || cancelled) return;

      await drainAutonomyMessages();
    }

    void tickSchedules();
    void tickAutonomy();
    const interval = window.setInterval(() => void tickSchedules(), 30_000);
    const autonomyTickInterval = window.setInterval(() => void tickAutonomy(), 3 * 60_000);
    const autonomyDrainInterval = window.setInterval(() => void drainAutonomyMessages(), 30_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearInterval(autonomyTickInterval);
      window.clearInterval(autonomyDrainInterval);
    };
  }, [transitionTo]);

  function clearConversation() {
    stopSpeaking();
    setMessages([]);
    setConversationId(null);
    setStatusNote(null);
    setVoiceNote(null);
    setPendingWriteProposal(null);
    transitionTo("calm", 1500);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    window.localStorage.removeItem(LOCAL_CHAT_STORAGE_KEY);
    window.localStorage.removeItem(LOCAL_CONVERSATION_STORAGE_KEY);
  }

  function rememberConversationId(id: string | null | undefined) {
    if (!id) return;
    setConversationId(id);
    window.localStorage.setItem(LOCAL_CONVERSATION_STORAGE_KEY, id);
  }

  function clearVoiceNoticeSoon() {
    if (voiceNoticeTimer.current) clearTimeout(voiceNoticeTimer.current);
    voiceNoticeTimer.current = setTimeout(() => setVoiceNote(null), 4500);
  }

  function updateVoiceStatus(note: string | null) {
    if (voiceNoticeTimer.current) clearTimeout(voiceNoticeTimer.current);
    setVoiceNote(note);
    if (
      note &&
      ![
        "Listening...",
        "Thinking...",
        "Transcribing locally...",
        "Waiting for microphone...",
      ].includes(note)
    )
      clearVoiceNoticeSoon();
  }

  function showCapabilityNote(note: string) {
    setStatusNote(note);
    transitionTo("calm", 1400);
    window.setTimeout(() => setStatusNote(null), 3500);
  }

  async function runFileTool(name: FileToolResult["name"]) {
    setFileToolPending(true);
    setFileResult(null);
    setStatusNote(null);

    try {
      const response = await fetch("/api/tools/files", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          path: filePath.trim() || ".",
          query: fileQuery.trim() || undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as FileToolResult & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? "File tool failed.");
      }

      setFileResult(data);
      setStatusNote(data.summary);
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: data.ok ? "I checked it." : "That file tool did not go through.",
          toolReceipts: [data],
        },
      ]);
      transitionTo("happy", 1200);
    } catch (error) {
      setStatusNote(error instanceof Error ? error.message : "File tool failed.");
      transitionTo("alert", 1800);
    } finally {
      setFileToolPending(false);
    }
  }

  const filePanel = filePanelOpen ? (
    <div className="relative z-20 mb-3 max-h-[45vh] overflow-hidden rounded-2xl bg-white/[0.085] p-4 shadow-[inset_0_1px_0_oklch(1_0_0_/_20%),inset_0_-22px_34px_oklch(0_0_0_/_13%),0_24px_80px_oklch(0_0_0_/_26%)] ring-1 ring-white/18 backdrop-blur-2xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">Files</p>
          <h3 className="mt-1 text-base font-semibold">Workspace access</h3>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
            Read-only by default. Writes still go through chat and require approval.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close files"
          title="Close files"
          onClick={() => setFilePanelOpen(false)}
        >
          <X className="size-4" />
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <input
          value={filePath}
          onChange={(event) => setFilePath(event.target.value)}
          placeholder="Folder or file path, like src/app or README.md"
          className="h-10 min-w-0 rounded-xl border border-white/14 bg-white/[0.08] px-3 text-sm outline-none backdrop-blur-2xl placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/24"
        />
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => runFileTool("list_directory")}
            disabled={fileToolPending}
            className="gap-1.5"
          >
            <FolderOpen className="size-4" />
            List
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => runFileTool("read_file")}
            disabled={fileToolPending}
          >
            Read
          </Button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
        <input
          value={fileQuery}
          onChange={(event) => setFileQuery(event.target.value)}
          placeholder="Search text inside files"
          className="h-10 min-w-0 rounded-xl border border-white/14 bg-white/[0.08] px-3 text-sm outline-none backdrop-blur-2xl placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/24"
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => runFileTool("search_files")}
          disabled={fileToolPending || !fileQuery.trim()}
          className="gap-1.5"
        >
          <Search className="size-4" />
          Search
        </Button>
      </div>

      {fileResult ? (
        <div className="mt-4">
          <p className="text-xs font-medium text-muted-foreground">{fileResult.summary}</p>
          <pre className="mt-2 max-h-44 overflow-auto rounded-xl bg-black/30 p-3 text-xs leading-5 text-muted-foreground ring-1 ring-white/10">
            {fileResult.content}
          </pre>
        </div>
      ) : null}
    </div>
  ) : null;

  function displayMessageContent(message: AssistantMessage) {
    if (message.role !== "assistant") return message.content;

    const withoutMode = message.content
      .replace(/\nMode: local fallback[\s\S]*$/i, "")
      .replace(/\bMissed reminder caught up:/gi, "Reminder caught up:")
      .replace(/\bMissed reminder:/gi, "Reminder caught up:")
      .trim();
    const shouldShowMemory =
      withoutMode.includes("saved locally in this browser") ||
      withoutMode.includes("I don’t have anything saved about you yet");
    const withoutMemoryAside = shouldShowMemory
      ? withoutMode
      : withoutMode
          .replace(/\n\nWhat I'm keeping in mind:[\s\S]*?(?=\n\nNext(?: move)?:|$)/i, "")
          .replace(/\n\nI'm keeping this in mind too:[\s\S]*$/i, "")
          .replace(/\n\nI'm keeping a few things in mind too:[\s\S]*$/i, "")
          .trim();
    const legacyStructuredFallbacks = [
      "I can help make this manageable.",
      "I'm here with you.\n\nTell me the messy version.",
      "Let's make today smaller.",
      "Yeah, memory should be selective.",
      "I'm here. We'll slow it down.",
      "Voice should feel natural and obvious.",
      "Let's make food feel easier.",
      "I can help with files, but I want a permission gate first.",
    ];

    if (legacyStructuredFallbacks.some((prefix) => withoutMemoryAside.startsWith(prefix))) {
      return withoutMemoryAside.replace(/\n\nNext(?: move)?:[\s\S]*$/i, "").trim();
    }

    return withoutMemoryAside;
  }

  function toggleVoiceReplies() {
    stopSpeaking();
    setVoiceReplies((current) => {
      const next = !current;
      setVoiceNote(next ? "Voice replies on." : "Voice replies off.");
      clearVoiceNoticeSoon();
      return next;
    });
  }

  function speakAssistantReply(content: string) {
    if (!voiceReplies || typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const spoken = content
      .replace(/\nMode: local fallback[\s\S]*$/i, "")
      .replace(/\n\nWhat I'm keeping in mind:[\s\S]*?(?=\n\nNext(?: move)?:|$)/i, "")
      .replace(/\n\nI'm keeping this in mind too:[\s\S]*$/i, "")
      .replace(/\n\nI'm keeping a few things in mind too:[\s\S]*$/i, "")
      .replace(/\nNext:/g, ". Next:")
      .replace(/\nNext move:/g, ".")
      .replace(/\s+/g, " ")
      .trim();

    if (!spoken) return;

    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utteranceRef.current = utterance;
    utterance.rate = 0.95;
    utterance.pitch = 0.95;
    utterance.onstart = () => {
      if (utteranceRef.current !== utterance) return;
      setSpeaking(true);
      setVoiceNote("Speaking reply.");
      transitionTo("talking");
    };
    utterance.onend = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setSpeaking(false);
      setVoiceNote(null);
      transitionTo("idle");
    };
    utterance.onerror = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setSpeaking(false);
      transitionTo("idle");
      setVoiceNote("Voice reply could not play.");
      clearVoiceNoticeSoon();
    };
    window.speechSynthesis.speak(utterance);
  }

  function exportConversation() {
    const transcript = messages
      .map((message) => `${message.role === "user" ? "You" : "Solen"}: ${message.content}`)
      .join("\n\n");
    const blob = new Blob([transcript || "No conversation yet."], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `solen-conversation-${new Date().toISOString().slice(0, 10)}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function approveWriteProposal() {
    if (!pendingWriteProposal) return;

    setWriteProposalPending(true);
    try {
      const response = await fetch("/api/tools/write-proposals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          approved: true,
          proposalId: pendingWriteProposal.id,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        summary?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? "Could not apply that write proposal.");
      }

      setStatusNote(data.summary ?? `Applied ${pendingWriteProposal.path}.`);
      setPendingWriteProposal(null);
      transitionTo("happy", 1800);
    } catch (error) {
      setStatusNote(
        error instanceof Error ? error.message : "Could not apply that write proposal."
      );
      transitionTo("alert", 2200);
    } finally {
      setWriteProposalPending(false);
    }
  }

  async function dismissWriteProposal() {
    if (!pendingWriteProposal) return;
    const proposalId = pendingWriteProposal.id;
    setPendingWriteProposal(null);
    await fetch("/api/tools/write-proposals", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ approved: false, proposalId }),
    }).catch(() => {});
  }

  function moveDock(event: React.PointerEvent<HTMLButtonElement>) {
    const next = {
      x: Math.max(8, Math.min(event.clientX - dragOffsetRef.current.x, window.innerWidth - 88)),
      y: Math.max(8, Math.min(event.clientY - dragOffsetRef.current.y, window.innerHeight - 88)),
    };
    setDockPosition(next);
    window.localStorage.setItem(LOCAL_DOCK_POSITION_STORAGE_KEY, JSON.stringify(next));
  }

  if (minimized) {
    return (
      <button
        type="button"
        aria-label="Open Solen"
        title="Open Solen"
        onClick={() => setMinimized(false)}
        onPointerDown={(event) => {
          dragOffsetRef.current = {
            x: event.clientX - dockPosition.x,
            y: event.clientY - dockPosition.y,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) moveDock(event);
        }}
        className="fixed z-50 flex size-20 touch-none items-center justify-center rounded-full bg-background/78 shadow-2xl shadow-primary/25 ring-1 ring-white/10 backdrop-blur-xl transition-transform hover:scale-105"
        style={{ left: dockPosition.x, top: dockPosition.y }}
      >
        <span className="absolute inset-2 rounded-full bg-[conic-gradient(from_210deg,oklch(0.76_0.15_172_/_35%),oklch(0.72_0.17_28_/_32%),oklch(0.66_0.17_355_/_26%),oklch(0.76_0.15_172_/_35%))]" />
        <span className="absolute size-10 rounded-full bg-primary/25 blur-md" />
        <span className="relative size-7 rounded-full bg-primary shadow-lg shadow-primary/40" />
      </button>
    );
  }

  const visibleMessages = messages.filter((message) => !isLegacySetupMessage(message));

  async function handleMessage(message: string) {
    stopSpeaking();
    const analysis = classifyMemoryFromUserMessage(message);
    const nextMemoryItems = mergeMemoryCandidates(memoryItems, analysis.candidates);
    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: message }];
    const privateContext = [
      ...localMemoryContext(nextMemoryItems),
      conversationModeContext(nextMessages),
    ];
    setMessages(nextMessages);
    setMemoryItems(nextMemoryItems);
    setStatusNote(analysis.rejected[0]?.reason ?? null);
    setPending(true);
    setVoiceNote("Thinking...");
    transitionTo("thinking");

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: assistantRequestMessages(nextMessages),
          conversationId,
          localMemoryContext: privateContext,
          preferredProvider: aiPreference.provider,
          preferredModel:
            aiPreference.provider === "local"
              ? aiPreference.localModel
              : aiPreference.provider === "openai"
                ? aiPreference.openaiModel
                : aiPreference.openrouterModel,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as AssistantApiResponse;

      if (!response.ok) {
        throw new Error(data.error ?? "Solen could not answer right now.");
      }

      if (Array.isArray(data.memoryItems)) {
        setMemoryItems(parseLocalMemoryItems(JSON.stringify(data.memoryItems)));
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.content ?? "I'm here, but I don't have the words for that yet.",
          toolReceipts: data.toolExecutions?.length ? data.toolExecutions : undefined,
          writeProposalReceipt: data.writeProposal
            ? { path: data.writeProposal.path, summary: data.writeProposal.summary }
            : undefined,
        },
      ]);
      setVoiceNote(null);
      transitionTo("idle");
      speakAssistantReply(data.content ?? "");
      setPendingWriteProposal(data.writeProposal ?? null);
      const toolExecution = data.toolExecutions?.[0];
      setStatusNote(
        data.writeProposal
          ? `Write proposal ready: ${data.writeProposal.path}`
          : toolExecution
            ? `${toolStatusLabel(toolExecution.name)}: ${toolExecution.summary}`
            : null
      );
      rememberConversationId(data.conversationId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Solen could not answer right now.";
      setStatusNote(message);
      setVoiceNote(null);
      transitionTo("alert", 2500);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="relative flex h-[calc(100vh-2rem)] min-h-0 flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-8 z-0 flex justify-center opacity-85">
        <div className="absolute top-10 size-96 rounded-full bg-[radial-gradient(circle,color-mix(in_oklch,var(--primary)_20%,transparent),transparent_66%)] blur-3xl" />
        <Orb size={330} state={orbState} className="relative max-h-full max-w-full" />
      </div>

      <div className="relative z-20 flex justify-end px-4 py-4 sm:px-5">
        <div className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-white/[0.07] p-1 shadow-[inset_0_1px_0_oklch(1_0_0_/_18%),inset_0_-18px_24px_oklch(0_0_0_/_10%),0_18px_50px_oklch(0_0_0_/_16%)] ring-1 ring-white/16 backdrop-blur-2xl">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={voiceReplies ? "Turn voice replies off" : "Turn voice replies on"}
            title={voiceReplies ? "Turn voice replies off" : "Turn voice replies on"}
            onClick={toggleVoiceReplies}
          >
            {voiceReplies ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Export conversation"
            title="Export conversation"
            onClick={exportConversation}
          >
            <Download className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Clear conversation"
            title="Clear conversation"
            onClick={clearConversation}
            disabled={messages.length === 0}
          >
            <Trash2 className="size-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Minimize Solen"
            title="Minimize Solen"
            onClick={() => setMinimized(true)}
          >
            <Minus className="size-4" />
          </Button>
        </div>
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col px-4 pb-4 sm:px-6 lg:px-8">
        <div
          className="relative mx-auto flex min-h-0 w-full flex-1 flex-col gap-4 pt-[19rem]"
          style={{ maxWidth: "860px" }}
        >
          {pendingWriteProposal ? (
            <div className="relative z-20 max-w-[46rem] overflow-hidden rounded-xl bg-white/[0.09] p-4 shadow-[inset_0_1px_0_oklch(1_0_0_/_20%),inset_0_-18px_28px_oklch(0_0_0_/_12%),0_22px_70px_oklch(0_0_0_/_26%)] ring-1 ring-white/18 backdrop-blur-2xl">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,oklch(0.78_0.16_183_/_72%),oklch(0.7_0.22_330_/_64%),transparent)]" />
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">
                    Write approval
                  </p>
                  <h3 className="mt-1 break-words text-base font-semibold">
                    {writeProposalActionLabel(pendingWriteProposal)} {pendingWriteProposal.path}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {pendingWriteProposal.summary}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={approveWriteProposal}
                    disabled={writeProposalPending}
                    className="gap-1.5"
                  >
                    <Check className="size-4" />
                    Approve
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void dismissWriteProposal()}
                    disabled={writeProposalPending}
                    className="gap-1.5"
                  >
                    <X className="size-4" />
                    Dismiss
                  </Button>
                </div>
              </div>
              <pre className="mt-3 max-h-40 overflow-auto rounded-md bg-black/30 p-3 text-xs leading-5 text-muted-foreground ring-1 ring-white/8">
                {writeProposalPreview(pendingWriteProposal)}
              </pre>
            </div>
          ) : null}

          {visibleMessages.length === 0 ? (
            <div className="relative z-10 mt-auto min-h-10" aria-hidden="true" />
          ) : (
            <div className="relative z-10 mt-auto min-h-0 w-full flex-1 space-y-8 overflow-y-auto py-4 pr-2">
              {visibleMessages.map((msg, i) => (
                <article key={i} className="grid gap-2">
                  <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                    {msg.role === "user" ? "You" : "Solen"}
                  </p>
                  <div
                    className={
                      msg.role === "user"
                        ? "max-w-[44rem] text-base leading-7 text-foreground"
                        : "max-w-[46rem] whitespace-pre-line rounded-xl bg-white/[0.075] px-5 py-4 text-base leading-7 text-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_16%),inset_0_-20px_26px_oklch(0_0_0_/_12%),0_18px_50px_oklch(0_0_0_/_16%)] ring-1 ring-white/16 backdrop-blur-2xl"
                    }
                  >
                    {displayMessageContent(msg)}
                  </div>
                  {msg.role === "assistant" &&
                  (msg.toolReceipts?.length || msg.writeProposalReceipt) ? (
                    <div className="grid max-w-[46rem] gap-2">
                      {msg.toolReceipts?.map((receipt, receiptIndex) => {
                        const input = toolReceiptInput(receipt.input);
                        return (
                          <div
                            key={`${receipt.name}-${receiptIndex}`}
                            className="rounded-lg bg-white/[0.06] px-3 py-2 text-xs leading-5 text-muted-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_14%)] ring-1 ring-white/12 backdrop-blur-xl"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span
                                className={
                                  receipt.ok
                                    ? "font-medium text-primary"
                                    : "font-medium text-destructive"
                                }
                              >
                                {toolReceiptLabel(receipt.name)}
                              </span>
                              <span>{normalizeReminderLanguage(receipt.summary)}</span>
                            </div>
                            {input ? (
                              <p className="mt-1 truncate text-[11px] opacity-75">{input}</p>
                            ) : null}
                          </div>
                        );
                      })}
                      {msg.writeProposalReceipt ? (
                        <div className="rounded-lg bg-white/[0.06] px-3 py-2 text-xs leading-5 text-muted-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_14%)] ring-1 ring-white/12 backdrop-blur-xl">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-medium text-primary">Write approval</span>
                            <span>{msg.writeProposalReceipt.summary}</span>
                          </div>
                          <p className="mt-1 truncate text-[11px] opacity-75">
                            path: {msg.writeProposalReceipt.path}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}

          <div className="relative z-20 w-full">
            {filePanel}
            <ChatInput
              onSubmit={handleMessage}
              disabled={pending}
              onVoiceStatus={updateVoiceStatus}
              speaking={speaking}
              onStopSpeaking={stopSpeaking}
              onVoiceStart={stopSpeaking}
            />
            {statusNote || voiceNote ? (
              <p
                role="status"
                aria-live="polite"
                className="mx-auto mt-2 max-w-xl text-center text-xs text-muted-foreground"
              >
                {[voiceNote, statusNote].filter(Boolean).join(" · ")}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {CAPABILITIES.map((item) => (
                <button
                  type="button"
                  key={item.label}
                  onClick={() => {
                    if (item.label === "Files") {
                      setFilePanelOpen((current) => !current);
                      setStatusNote(
                        "Files are read-only here. Ask Solen to create or update a file to get an approval card."
                      );
                      return;
                    }
                    showCapabilityNote(item.note);
                  }}
                  disabled={pending}
                  className="group flex items-center gap-2 rounded-full bg-white/[0.09] px-3 py-2 text-left text-xs text-muted-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_18%),inset_0_-14px_22px_oklch(0_0_0_/_10%),0_14px_34px_oklch(0_0_0_/_16%)] ring-1 ring-white/18 backdrop-blur-2xl transition-colors hover:bg-white/[0.14] hover:text-foreground hover:ring-primary/35 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <item.icon className="size-3.5 shrink-0 transition-colors group-hover:text-primary" />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              className="mx-auto mt-3 flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              <Maximize2 className="size-3.5 rotate-45" />
              Keep Solen close
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
