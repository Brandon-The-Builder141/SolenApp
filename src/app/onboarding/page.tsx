import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { getSessionState } from "@/lib/auth/session";

export default async function OnboardingPage() {
  const session = await getSessionState();

  if (!session.configured) redirect("/");
  if (!session.user) redirect("/welcome");
  if (session.user.onboarded) redirect("/");

  return (
    <AuthPageShell
      title="Nice to meet you."
      subtitle="One name is enough for now. Solen will learn the rest as you go."
    >
      <OnboardingForm />
    </AuthPageShell>
  );
}
