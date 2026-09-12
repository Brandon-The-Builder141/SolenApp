"use client";

import { useActionState } from "react";
import { signUpAction } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function ErrorNote({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="text-sm text-destructive" role="alert">
      {message}
    </p>
  );
}

export function SignUpForm() {
  const [state, formAction, pending] = useActionState(signUpAction, {});

  if (state.needsEmailConfirmation) {
    return (
      <div className="space-y-3">
        <p className="text-sm leading-6 text-muted-foreground">
          Check your inbox for a confirmation email. Once you confirm, come back and sign in.
        </p>
        <p className="text-sm text-muted-foreground">It will wait for you.</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <ErrorNote message={state.error} />
      <div className="space-y-2">
        <Label htmlFor="signup-displayName">What should we call you?</Label>
        <Input
          id="signup-displayName"
          name="displayName"
          autoComplete="name"
          maxLength={40}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="signup-email">Email</Label>
        <Input id="signup-email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="signup-password">Password</Label>
        <Input
          id="signup-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Creating…" : "Create account"}
      </Button>
    </form>
  );
}
