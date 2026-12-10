"use client";

import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Button, Icon, Input } from "@/components/primitives";
import { authClient } from "@/lib/auth-client";

const emailSchema = z.string().trim().pipe(z.email());

type Pending = "email" | "github" | "google" | null;

export type LoginFormProps = {
  /** Already passed through `safeReturnTo` on the server. */
  callbackURL: string;
  /** Prefill, e.g. from an expired link's `?email=` (AUTH-EC-02). */
  initialEmail: string;
  /** Banner copy for `?error=`, resolved on the server. */
  errorMessage: string | null;
  /** Copy for errors the form itself receives (resolved on the server). */
  messages: { rateLimited: string; failed: string };
};

export function LoginForm({
  callbackURL,
  initialEmail,
  errorMessage,
  messages,
}: LoginFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(errorMessage);
  const [pending, setPending] = useState<Pending>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const busy = pending !== null;

  async function sendLink(address: string) {
    setPending("email");
    setBanner(null);
    const { error } = await authClient.signIn.magicLink({
      email: address,
      callbackURL,
    });
    setPending(null);
    if (!error) {
      setSentTo(address);
      return;
    }
    setBanner(error.status === 429 ? messages.rateLimited : messages.failed);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError(undefined);
    await sendLink(parsed.data);
  }

  async function signInWith(provider: "github" | "google") {
    setPending(provider);
    setBanner(null);
    // On success Better Auth's client navigates to the provider, so the
    // buttons stay disabled until the page unloads.
    const { error } = await authClient.signIn.social({ provider, callbackURL });
    if (error) {
      setPending(null);
      setBanner(messages.failed);
    }
  }

  const bannerView = banner ? (
    <p
      role="alert"
      className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm"
    >
      {banner}
    </p>
  ) : null;

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        {bannerView}
        <p role="status" className="flex items-start gap-2 text-sm">
          <Icon name="mail" />
          <span>Check your email for a sign-in link to {sentTo}</span>
        </p>
        <Button
          variant="secondary"
          loading={pending === "email"}
          disabled={busy}
          onClick={() => sendLink(sentTo)}
        >
          Resend link
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setSentTo(null);
            setBanner(null);
          }}
        >
          Use a different email
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {bannerView}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3">
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          error={emailError}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" loading={pending === "email"} disabled={busy}>
          {initialEmail && errorMessage
            ? "Send a new link"
            : "Continue with email"}
        </Button>
      </form>
      <div className="text-muted-foreground text-center text-xs">or</div>
      <Button
        variant="secondary"
        loading={pending === "github"}
        disabled={busy}
        onClick={() => signInWith("github")}
      >
        {pending === "github" ? null : <Icon name="github" />}
        Continue with GitHub
      </Button>
      <Button
        variant="secondary"
        loading={pending === "google"}
        disabled={busy}
        onClick={() => signInWith("google")}
      >
        {pending === "google" ? null : <Icon name="google" />}
        Continue with Google
      </Button>
    </div>
  );
}
