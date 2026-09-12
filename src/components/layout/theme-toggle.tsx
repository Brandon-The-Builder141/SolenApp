"use client";

import { Palette } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

const THEME_ORDER = ["rgb-glass", "aurora-glass", "ember-glass", "dark"];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const currentIndex = THEME_ORDER.indexOf(theme ?? "rgb-glass");
  const nextTheme = THEME_ORDER[(currentIndex + 1) % THEME_ORDER.length] ?? "rgb-glass";

  useEffect(() => {
    if (theme && !THEME_ORDER.includes(theme)) {
      setTheme("rgb-glass");
    }
  }, [setTheme, theme]);

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Switch visual theme"
      title="Switch visual theme"
      onClick={() => setTheme(nextTheme)}
      className="bg-white/[0.045] ring-1 ring-white/8 hover:bg-white/[0.09]"
    >
      <Palette className="size-5" />
    </Button>
  );
}
