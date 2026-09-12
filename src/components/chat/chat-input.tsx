"use client";

import { useState } from "react";
import { useLocalVoice } from "./use-local-voice";
import { Mic, MicOff, Send, Square } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Chat input bar with voice and send controls. */
export function ChatInput({
  onSubmit,
  disabled,
  onVoiceStatus,
  onVoiceStart,
  speaking,
  onStopSpeaking,
}: {
  onSubmit: (message: string) => void;
  disabled?: boolean;
  onVoiceStatus?: (status: string | null) => void;
  onVoiceStart?: () => void;
  speaking?: boolean;
  onStopSpeaking?: () => void;
}) {
  const [value, setValue] = useState("");
  const voice = useLocalVoice(onSubmit, onVoiceStatus, onVoiceStart);
  const listening = voice.state === "listening";
  const busy = voice.state === "requesting" || voice.state === "transcribing";
  function submitText(message: string) {
    if (disabled || voice.state !== "idle" || !message.trim()) return;
    onSubmit(message.trim());
    setValue("");
  }
  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    submitText(value);
  }
  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    submitText(value);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-center gap-2 rounded-2xl bg-white/[0.085] p-2 shadow-[inset_0_1px_0_oklch(1_0_0_/_22%),inset_0_-22px_36px_oklch(0_0_0_/_12%),0_24px_80px_oklch(0_0_0_/_28%)] ring-1 ring-white/18 backdrop-blur-2xl"
    >
      <Button
        type="button"
        variant={listening ? "default" : "outline"}
        size="icon"
        aria-label={listening ? "Stop recording and send" : "Talk to Solen"}
        title={listening ? "Stop recording and send" : "Talk to Solen"}
        disabled={busy || (disabled && !listening)}
        onClick={() => void voice.toggle()}
        className="size-11 rounded-xl border-0 bg-white/[0.105] shadow-[inset_0_1px_0_oklch(1_0_0_/_22%),inset_0_-14px_20px_oklch(0_0_0_/_12%)] ring-1 ring-white/18 backdrop-blur-2xl hover:bg-white/[0.16]"
      >
        {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
      </Button>
      {speaking && (
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label="Stop speaking"
          title="Stop speaking"
          onClick={onStopSpeaking}
        >
          <Square className="size-4" />
        </Button>
      )}
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Talk to Solen..."
        disabled={disabled || voice.state !== "idle"}
        rows={1}
        className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-white/14 bg-white/[0.08] px-4 py-3 text-sm text-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_18%),inset_0_-16px_24px_oklch(0_0_0_/_10%)] outline-none backdrop-blur-2xl placeholder:text-muted-foreground transition-colors focus:bg-white/[0.12] focus:ring-2 focus:ring-primary/24 disabled:opacity-50"
      />
      <Button
        type="submit"
        aria-label="Send message"
        title="Send message"
        disabled={disabled || voice.state !== "idle" || !value.trim()}
        className="h-11 rounded-xl bg-primary/88 px-4 text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_28%),0_18px_44px_color-mix(in_oklch,var(--primary)_28%,transparent)] ring-1 ring-white/18 backdrop-blur-xl hover:bg-primary"
      >
        <Send className="size-4" />
        <span className="hidden text-sm font-medium sm:inline">Send</span>
      </Button>
    </form>
  );
}
