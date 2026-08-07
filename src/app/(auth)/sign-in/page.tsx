"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";

import { requestSignInCode, verifySignInCode, type ActionState } from "./actions";
import { Arrow, Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

/**
 * Client sign-in.
 *
 * No password, because clients sign in perhaps four times over a project and
 * would forget one every time. An emailed code proves control of the inbox we
 * already send everything to, and the order number is available as a second
 * factor for anyone who wants it.
 */
export default function SignInPage() {
  const [request, requestAction] = useActionState<ActionState, FormData>(requestSignInCode, {
    stage: "request",
  });
  const [verify, verifyAction] = useActionState<ActionState, FormData>(verifySignInCode, {
    stage: "verify",
  });

  const state = request.stage === "verify" ? { ...request, ...verify } : request;
  const onVerifyStep = request.stage === "verify";
  const email = verify.email ?? request.email ?? "";

  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (onVerifyStep) codeRef.current?.focus();
  }, [onVerifyStep]);

  return (
    <div className="mx-auto w-full max-w-[26rem]">
      <p className="label flex items-center gap-3 pb-6">
        <span className="inline-block h-px w-8 bg-oxide" />
        Client portal
      </p>

      <h1 className="text-title">{onVerifyStep ? "Check your email." : "Welcome back."}</h1>

      <p className="pt-5 text-[0.9375rem] leading-relaxed text-soft pretty">
        {onVerifyStep
          ? `We've sent a six-digit code to ${email}. It works once and expires in fifteen minutes.`
          : "Enter the email address you gave us and we'll send a one-time code. No password to remember."}
      </p>

      {state.error ? (
        <p role="alert" className="mt-7 border-l-2 border-critical bg-critical-wash px-4 py-3 text-[0.875rem] text-critical">
          {state.error}
        </p>
      ) : null}

      {!state.error && state.notice && onVerifyStep ? (
        <p className="mt-7 border-l-2 border-moss bg-moss-wash px-4 py-3 text-[0.875rem] text-ink">
          {state.notice}
        </p>
      ) : null}

      {onVerifyStep ? (
        <form action={verifyAction} className="pt-9">
          <input type="hidden" name="email" value={email} />

          <Field label="Six-digit code" required>
            <Input
              ref={codeRef}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="000000"
              required
              className="tnum text-[1.75rem] tracking-[0.35em]"
            />
          </Field>

          <div className="pt-8">
            <SubmitButton label="Open my portal" pendingLabel="Checking…" />
          </div>

          <p className="pt-6 text-[0.8125rem] text-faint">
            Didn't arrive? Check spam, then{" "}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="text-oxide underline underline-offset-2"
            >
              start again
            </button>
            .
          </p>
        </form>
      ) : (
        <form action={requestAction} className="pt-9">
          <div className="grid gap-7">
            <Field label="Email address" required>
              <Input
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@yourbusiness.co.uk"
                required
                autoFocus
              />
            </Field>

            <Field
              label="Order number"
              optional
              hint="On your booking confirmation, like HLD-4F82A1. Adds a second check if you'd like one."
            >
              <Input name="orderNumber" placeholder="HLD-______" className="tnum uppercase" />
            </Field>
          </div>

          <div className="pt-8">
            <SubmitButton label="Send my code" pendingLabel="Sending…" />
          </div>
        </form>
      )}

      <div className="mt-12 border-t border-line pt-6">
        <p className="text-[0.8125rem] leading-relaxed text-faint">
          Not a client yet?{" "}
          <Link href="/book" className="text-oxide underline underline-offset-2">
            Book a discovery call
          </Link>{" "}
          — it's free, and so is everything until the final review.
        </p>
        <p className="pt-3 text-[0.8125rem] text-faint">
          Studio team?{" "}
          <Link href="/admin/sign-in" className="underline underline-offset-2 hover:text-ink">
            Sign in here
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending ? pendingLabel : label}
      {!pending ? <Arrow /> : null}
    </Button>
  );
}
