"use client";

import { Moon } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

interface DreamEntry {
  id: string;
  topic: string;
  bucket: string;
  content: string;
  createdAtMs: number;
  surfacedInChatAtMs: number | null;
}

export function DreamLog() {
  const [dreams, setDreams] = useState<DreamEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/autonomy/dreams")
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as { dreams?: DreamEntry[] };
        if (!cancelled) setDreams(data.dreams ?? []);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loaded && dreams.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing yet. When you&apos;re away long enough, Solen may have private thoughts here
        instead of reaching out directly.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {dreams.map((dream) => (
        <Card key={dream.id} size="sm">
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Moon className="size-3.5" />
              <span>{new Date(dream.createdAtMs).toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary">{dream.bucket}</Badge>
              {dream.surfacedInChatAtMs && <Badge variant="outline">Mentioned</Badge>}
            </div>
          </CardHeader>
          <CardContent className="text-sm">
            <p className="text-muted-foreground/80 text-xs">on {dream.topic}</p>
            <p className="mt-1">{dream.content}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
