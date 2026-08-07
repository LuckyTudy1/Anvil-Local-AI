"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { adminSignIn, type ActionState } from "../../sign-in/actions";
import { Arrow, Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export default function AdminSignInPage() {
  const [state, action] = useActionState<ActionState, FormData>(adminSignIn, {});

  return (
    <div className="mx-auto w-full max-w-[26rem]">
      <p className="label flex items-center gap-3 pb-6">
        <span className="inline-block h-px w-8 bg-oxide" />
        Studio
      </p>

      <h1 className="text-title">Operations console.</h1>

      <p className="pt-5 text-[0.9375rem] leading-relaxed text-soft pretty">
        Bookings, pipeline, hosting, maintenance and the year-end ledger.
      </p>

      {state.error ? (
        <p role="alert" className="mt-7 border-l-2 border-critical bg-critical-wash px-4 py-3 text-[0.875rem] text-critical">
          {state.error}
        </p>
      ) : null}

      <form action={action} className="pt-9">
        <div className="grid gap-7">
          <Field label="Email" required>
            <Input name="email" type="email" autoComplete="username" required autoFocus />
          </Field>
          <Field label="Password" required>
            <Input name="password" type="password" autoComplete="current-password" required />
          </Field>
        </div>

        <div className="pt-8">
          <SubmitButton />
        </div>
      </form>

      <div className="mt-12 border-t border-line pt-6">
        <p className="text-[0.8125rem] text-faint">
          Looking for your project?{" "}
          <Link href="/sign-in" className="text-oxide underline underline-offset-2">
            Client portal
          </Link>
        </p>
      </div>
    </div>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending ? "Signing in…" : "Sign in"}
      {!pending ? <Arrow /> : null}
    </Button>
  );
}
