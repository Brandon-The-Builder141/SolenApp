import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { AuthForm } from "@/components/auth/auth-form";
import { getSessionState } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export default async function WelcomePage() {
  const session = await getSessionState();

  if (session.configured && session.user) {
    redirect("/");
  }

  if (!session.configured) {
    return (
      <AuthPageShell
        title="Solen is waiting for a connection"
        subtitle="Nothing is stored until a Supabase project is connected."
      >
        <div className="space-y-3 text-sm leading-6 text-muted-foreground">
          <p>
            The application is fully built, but it only talks real data. Point it at a Supabase
            project first:
          </p>
          <ul className="space-y-1 font-mono text-xs">
            <li>NEXT_PUBLIC_SUPABASE_URL</li>
            <li>NEXT_PUBLIC_SUPABASE_ANON_KEY</li>
          </ul>
          <p>
            Add them to <code className="font-mono text-xs">.env.local</code>, restart the dev
            server, then come back here. No account creation happens before that.
          </p>
        </div>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      title="Welcome to Solen"
      subtitle="The part of your life that remembers things so you don't have to."
    >
      <AuthForm />
    </AuthPageShell>
  );
}
