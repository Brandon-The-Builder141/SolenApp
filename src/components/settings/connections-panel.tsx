import { Bot, CheckCircle2, Database, KeyRound, Radio, Search, Volume2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const CONNECTIONS = [
  {
    name: "Supabase",
    description: "Memory, conversations, and account-backed data.",
    icon: Database,
    key: "supabase" as const,
  },
  {
    name: "OpenAI",
    description: "Primary conversation backend for Solen.",
    icon: KeyRound,
    key: "openai" as const,
  },
  {
    name: "OpenRouter",
    description: "Optional fallback and free-model route.",
    icon: Bot,
    key: "openrouter" as const,
  },
  {
    name: "Fish Audio",
    description: "Optional generated voice for spoken replies.",
    icon: Volume2,
    key: "fishAudio" as const,
  },
  {
    name: "Tavily",
    description: "Optional web search provider for fresh information.",
    icon: Search,
    key: "tavily" as const,
  },
];

export function ConnectionsPanel({
  supabaseConfigured,
  openaiConfigured,
  openrouterConfigured,
  voiceConfigured,
  searchConfigured,
}: {
  supabaseConfigured: boolean;
  openaiConfigured: boolean;
  openrouterConfigured: boolean;
  voiceConfigured: boolean;
  searchConfigured: boolean;
}) {
  const status = {
    supabase: supabaseConfigured,
    openai: openaiConfigured,
    openrouter: openrouterConfigured,
    fishAudio: voiceConfigured,
    tavily: searchConfigured,
  };

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Connections</h2>
        <p className="text-sm text-muted-foreground">Service status for Solen’s backend.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {CONNECTIONS.map((connection) => {
          const ready = status[connection.key];
          const Icon = connection.icon;

          return (
            <Card key={connection.name} className="bg-card/70">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between gap-3 text-base">
                  <span className="flex items-center gap-2">
                    <Icon className="size-4 text-muted-foreground" />
                    {connection.name}
                  </span>
                  <Badge variant={ready ? "default" : "outline"}>
                    {ready ? <CheckCircle2 className="size-3" /> : <Radio className="size-3" />}
                    {ready ? "Ready" : "Not connected"}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{connection.description}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
