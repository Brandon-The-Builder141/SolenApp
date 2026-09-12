"use client";

import { Code2, Dumbbell, FlameKindling, FolderOpen, Mic2, Moon } from "lucide-react";

const SUGGESTIONS = [
  { label: "Food", icon: FlameKindling, prompt: "I'm hungry and don't want to think too hard." },
  { label: "Files", icon: FolderOpen, prompt: "My files are a mess and I need a sane plan." },
  { label: "Talk", icon: Mic2, prompt: "I want to talk this through out loud." },
  { label: "Move", icon: Dumbbell, prompt: "I need a simple workout that won't fry me." },
  { label: "Reset", icon: Moon, prompt: "I'm overwhelmed. Help me come down." },
  { label: "Focus", icon: Code2, prompt: "Sit with me while I code for an hour." },
];

/** Quick-start suggestion buttons for the assistant landing view. */
export function SuggestionGrid({
  onSelect,
  disabled,
}: {
  onSelect: (message: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {SUGGESTIONS.map((suggestion) => (
        <button
          key={suggestion.label}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(suggestion.prompt)}
          className="group flex min-h-24 flex-col justify-between rounded-lg bg-white/[0.065] p-3 text-left text-sm text-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_8%),0_14px_36px_oklch(0_0_0_/_12%)] ring-1 ring-white/7 backdrop-blur transition-colors hover:bg-white/[0.11] hover:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <suggestion.icon className="size-4 text-muted-foreground transition-colors group-hover:text-primary" />
          <span className="font-medium">{suggestion.label}</span>
        </button>
      ))}
    </div>
  );
}
