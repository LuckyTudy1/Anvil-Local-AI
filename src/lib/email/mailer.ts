import "server-only";

import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import type { BuiltEmail } from "@/lib/email/templates";

/**
 * Delivery.
 *
 * Sending is deliberately fire-and-forget: a client's booking must succeed even
 * if the mail provider is having a bad afternoon. Every attempt is written to
 * EmailLog, so a failed send is visible in the admin console rather than lost
 * to a server log nobody reads.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export type SendResult = { ok: boolean; status: "sent" | "logged" | "failed"; error?: string };

function fromAddress() {
  return process.env.EMAIL_FROM ?? `${BRAND.name} <${BRAND.email}>`;
}

async function record(to: string, email: BuiltEmail, status: string, error?: string) {
  try {
    await db.emailLog.create({
      data: { to, template: email.template, subject: email.subject, status, error },
    });
  } catch {
    // Logging must never be the thing that breaks a request.
  }
}

export async function sendEmail(to: string, email: BuiltEmail): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    // Development: print enough to verify the copy without a provider account.
    console.info(
      [
        "",
        "┌─ email (not sent — RESEND_API_KEY unset) ─────────────────────",
        `│ to:       ${to}`,
        `│ subject:  ${email.subject}`,
        `│ template: ${email.template}`,
        "└───────────────────────────────────────────────────────────────",
        email.text,
        "",
      ].join("\n"),
    );
    await record(to, email, "logged");
    return { ok: true, status: "logged" };
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(),
        to: [to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        headers: { "X-Entity-Ref-ID": email.template },
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("[email] send failed:", response.status, detail);
      await record(to, email, "failed", `${response.status}: ${detail.slice(0, 500)}`);
      return { ok: false, status: "failed", error: detail };
    }

    await record(to, email, "sent");
    return { ok: true, status: "sent" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[email] send threw:", message);
    await record(to, email, "failed", message);
    return { ok: false, status: "failed", error: message };
  }
}

/**
 * Sends without blocking the caller's response. Used inside server actions
 * where the user is waiting on a redirect and shouldn't pay for SMTP latency.
 */
export function sendEmailInBackground(to: string, email: BuiltEmail) {
  void sendEmail(to, email).catch((error) => {
    console.error("[email] background send failed:", error);
  });
}

export function studioEmailAddress() {
  return process.env.STUDIO_EMAIL ?? BRAND.email;
}
