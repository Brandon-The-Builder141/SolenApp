import { z } from "zod";
import {
  AI_PROVIDER_OPTIONS,
  defaultModelForProvider,
  isSupportedAiModel,
  normalizeOpenRouterModel,
} from "@/lib/ai/model-options";

export const ASSISTANT_MESSAGE_ROLES = ["user", "assistant"] as const;
export const MAX_ASSISTANT_MESSAGES = 24;
export const MAX_ASSISTANT_MESSAGE_CHARS = 4000;

export const assistantMessageSchema = z.object({
  role: z.enum(ASSISTANT_MESSAGE_ROLES),
  content: z.string().trim().min(1, "Message cannot be empty").max(MAX_ASSISTANT_MESSAGE_CHARS),
});

export const assistantRequestSchema = z
  .object({
    messages: z.array(assistantMessageSchema).min(1).max(MAX_ASSISTANT_MESSAGES),
    conversationId: z.string().uuid().optional().nullable(),
    localMemoryContext: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    preferredProvider: z.enum(AI_PROVIDER_OPTIONS).optional().default("local"),
    preferredModel: z.string().trim().min(1).max(180).optional(),
  })
  .transform((request, ctx) => {
    const selectedModel = request.preferredModel ?? defaultModelForProvider(request.preferredProvider);
    const preferredModel = request.preferredProvider === "openrouter" ? normalizeOpenRouterModel(selectedModel) : selectedModel;

    if (!isSupportedAiModel(request.preferredProvider, preferredModel)) {
      ctx.addIssue({
        code: "custom",
        path: ["preferredModel"],
        message: "Unsupported model for selected provider.",
      });
      return z.NEVER;
    }

    return { ...request, preferredModel };
  });

export type AssistantMessage = z.infer<typeof assistantMessageSchema>;
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;

// Bound transport history without modifying the locally displayed conversation.
// Keep the newest input intact so oversized commands are rejected, not changed.
export function assistantRequestMessages(messages: AssistantMessage[]): AssistantMessage[] {
  return messages.slice(-MAX_ASSISTANT_MESSAGES).map(({ role, content }, index, recent) => ({
    role,
    content: index === recent.length - 1 ? content : content.slice(0, MAX_ASSISTANT_MESSAGE_CHARS),
  }));
}
