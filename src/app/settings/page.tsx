import { redirect } from "next/navigation";
import { AiSettingsPanel } from "@/components/settings/ai-settings-panel";
import { CostPanel } from "@/components/settings/cost-panel";
import { ConnectionsPanel } from "@/components/settings/connections-panel";
import { SchedulesPanel } from "@/components/settings/schedules-panel";
import { ThemeSettingsPanel } from "@/components/settings/theme-settings-panel";
import { AppShell } from "@/components/layout/app-shell";
import { getSessionState } from "@/lib/auth/session";
import { getEnvFlags, readServerEnv } from "@/lib/env";

export default async function SettingsPage() {
  const session = await getSessionState();
  const env = readServerEnv();
  const flags = getEnvFlags();

  // Guard: clear, single-purpose redirects only when Supabase exists.
  if (session.configured && !session.user) redirect("/welcome");
  if (session.configured && session.user && !session.user.onboarded) {
    redirect("/onboarding");
  }

  return (
    <AppShell session={session}>
      <section className="space-y-6">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="max-w-prose text-muted-foreground">
            Keep Solen’s backend choices here. Secrets stay server-side and never get shown in the
            browser.
          </p>
        </header>

        <ThemeSettingsPanel />
        <CostPanel />
        <SchedulesPanel />
        <AiSettingsPanel
          openaiConfigured={Boolean(env?.OPENAI_API_KEY)}
          openrouterConfigured={Boolean(env?.OPENROUTER_API_KEY)}
        />
        <ConnectionsPanel
          supabaseConfigured={flags.supabaseConfigured}
          openaiConfigured={Boolean(env?.OPENAI_API_KEY)}
          openrouterConfigured={Boolean(env?.OPENROUTER_API_KEY)}
          voiceConfigured={flags.voiceConfigured}
          searchConfigured={flags.searchConfigured}
        />
      </section>
    </AppShell>
  );
}
