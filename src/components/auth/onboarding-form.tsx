"use client";

import { useActionState } from "react";
import { completeOnboardingAction } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function OnboardingForm() {
  const [state, formAction, pending] = useActionState(completeOnboardingAction, {});

  return (
    <form action={formAction} className="space-y-4">
      {state.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="onboarding-displayName">Your name</Label>
        <Input
          id="onboarding-displayName"
          name="displayName"
          autoComplete="name"
          maxLength={40}
          required
        />
      </div>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Saving…" : "Start"}
      </Button>
      <p className="text-xs text-muted-foreground">You can change this later.</p>
    </form>
  );
}
