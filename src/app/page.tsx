import { Database, MessageCircle, Volume2 } from "lucide-react";
import { SetupStatusCard } from "@/components/home/setup-status-card";
import { AppShell } from "@/components/layout/app-shell";
import { getEnvFlags } from "@/lib/env";

export default function HomePage() {
  const flags = getEnvFlags();

  return (
    <AppShell>
      <section className="space-y-8">
        <header className="space-y-2">
          <p className="text-sm text-muted-foreground">There you are.</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Welcome back.
          </h1>
          <p className="max-w-prose text-muted-foreground">
            Solen remembers what you want remembered and helps you carry less.
            No dashboard. No pressure to do more.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <SetupStatusCard
            title="Database"
            icon={Database}
            ready={flags.supabaseConfigured}
            description="Where your memories, conversations, and timers live."
            vars={["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]}
          />
          <SetupStatusCard
            title="AI chat"
            icon={MessageCircle}
            ready={flags.aiConfigured}
            description="OpenRouter powers conversations. Free models by default."
            vars={["OPENROUTER_API_KEY"]}
          />
          <SetupStatusCard
            title="Voice"
            icon={Volume2}
            ready={flags.voiceConfigured}
            description="Fish Audio gives Solen a voice. Optional."
            vars={["FISH_AUDIO_API_KEY"]}
          />
        </div>

        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold">Where things stand</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            The foundation is in — project, database schema, security boundaries,
            and shell.{" "}
            {flags.supabaseConfigured && flags.aiConfigured
              ? "Connections are up. Real data features come next."
              : "Finish the connections above and the first real features become possible."}
          </p>
        </section>
      </section>
    </AppShell>
  );
}