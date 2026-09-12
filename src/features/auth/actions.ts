"use server";

import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { onboardingSchema, signInSchema, signUpSchema } from "@/lib/validation/auth";

export interface AuthActionResult {
  error?: string;
  needsEmailConfirmation?: boolean;
}

function firstIssue(error: { issues: Array<{ message: string }> }) {
  return error.issues[0]?.message ?? "Invalid input";
}

export async function signInAction(
  _prev: AuthActionResult,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      error: "Solen is not connected to Supabase yet. Check the setup steps in Settings.",
    };
  }

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return { error: error.message };
  }

  redirect("/assistant");
}

export async function signUpAction(
  _prev: AuthActionResult,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    displayName: formData.get("displayName"),
  });

  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      error: "Solen is not connected to Supabase yet. Check the setup steps in Settings.",
    };
  }

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName },
    },
  });

  if (error) {
    return { error: error.message };
  }

  // Email confirmation required — no session yet.
  if (data.user && !data.session) {
    return { needsEmailConfirmation: true };
  }

  redirect("/assistant");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    redirect("/assistant");
  }
  await supabase.auth.signOut();
  redirect("/assistant");
}

export async function completeOnboardingAction(
  _prev: AuthActionResult,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = onboardingSchema.safeParse({
    displayName: formData.get("displayName"),
  });

  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      error: "Solen is not connected to Supabase yet. Check the setup steps in Settings.",
    };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/welcome");
  }

  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      display_name: parsed.data.displayName,
      onboarded_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    return { error: error.message };
  }

  redirect("/assistant");
}
