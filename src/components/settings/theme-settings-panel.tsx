"use client";

import { Check } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const THEMES = [
  {
    id: "rgb-glass",
    label: "RGB Glass",
    note: "Color-shifted glass with vivid background light.",
    swatches: ["oklch(0.78 0.18 181)", "oklch(0.68 0.2 338)", "oklch(0.74 0.17 61)"],
  },
  {
    id: "aurora-glass",
    label: "Aurora",
    note: "Cool green glass with calmer glow.",
    swatches: ["oklch(0.76 0.16 154)", "oklch(0.68 0.12 220)", "oklch(0.75 0.17 67)"],
  },
  {
    id: "ember-glass",
    label: "Ember",
    note: "Warm glass with low red and gold light.",
    swatches: ["oklch(0.76 0.18 56)", "oklch(0.66 0.18 18)", "oklch(0.58 0.13 300)"],
  },
  {
    id: "dark",
    label: "Classic Dark",
    note: "The original quiet Solen theme.",
    swatches: ["oklch(0.76 0.15 172)", "oklch(0.62 0.16 28)", "oklch(0.6 0.13 245)"],
  },
] as const;

export function ThemeSettingsPanel() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(timeout);
  }, []);

  return (
    <Card className="overflow-hidden bg-card/58 shadow-2xl shadow-black/20 backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Visual Theme</CardTitle>
        <CardDescription>
          Choose the glass tint while the full backdrop loops through Solen’s combined theme field.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2">
          {THEMES.map((item) => {
            const selected = mounted && theme === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTheme(item.id)}
                className={cn(
                  "relative overflow-hidden rounded-lg border border-white/12 bg-white/[0.055] p-4 text-left shadow-[inset_0_1px_0_oklch(1_0_0_/_10%),0_18px_42px_oklch(0_0_0_/_18%)] backdrop-blur-xl transition hover:border-primary/45 hover:bg-white/[0.08]",
                  selected && "border-primary/70 ring-2 ring-primary/25"
                )}
              >
                <span
                  className="absolute inset-0 opacity-55"
                  style={{
                    background: `radial-gradient(circle at 18% 10%, ${item.swatches[0]}, transparent 34%), radial-gradient(circle at 84% 16%, ${item.swatches[1]}, transparent 34%), radial-gradient(circle at 62% 92%, ${item.swatches[2]}, transparent 36%)`,
                  }}
                />
                <span className="relative flex items-start justify-between gap-3">
                  <span>
                    <span className="block text-sm font-semibold">{item.label}</span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {item.note}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/20 text-primary opacity-0 backdrop-blur",
                      selected && "opacity-100"
                    )}
                  >
                    <Check className="size-3.5" />
                  </span>
                </span>
                <span className="relative mt-4 flex gap-1.5">
                  {item.swatches.map((swatch) => (
                    <span
                      key={swatch}
                      className="size-5 rounded-full border border-white/25"
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
