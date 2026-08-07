"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  consumeLoginCode,
  createSession,
  destroySession,
  issueLoginCode,
  verifyPassword,
} from "@/lib/auth";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email/mailer";
import { signInCodeEmail } from "@/lib/email/templates";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { generateLoginCode, normaliseOrderNumber } from "@/lib/references";
import { adminSignInSchema, signInRequestSchema, signInVerifySchema } from "@/lib/validation";

export type ActionState = { error?: string; notice?: string; stage?: "request" | "verify"; email?: string };

async function clientIp() {
  const headerList = await headers();
  return (
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headerList.get("x-real-ip") ??
    "unknown"
  );
}

/**
 * Step one of client sign-in: email a six-digit code.
 *
 * The response is identical whether or not the address exists. Telling a
 * stranger "no account with that email" turns the sign-in form into a directory
 * of who we work with, which is not ours to give away.
 */
export async function requestSignInCode(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ip = await clientIp();
  if (!checkRateLimit(`signin-request:${ip}`, { max: 8, windowMs: 15 * 60_000 }).ok) {
    return { stage: "request", error: "Too many attempts. Give it fifteen minutes." };
  }

  const parsed = signInRequestSchema.safeParse({
    email: formData.get("email"),
    orderNumber: formData.get("orderNumber"),
  });

  if (!parsed.success) {
    return { stage: "request", error: parsed.error.issues[0]?.message ?? "Please check those details." };
  }

  const { email, orderNumber } = parsed.data;

  const user = await db.user.findUnique({
    where: { email },
    include: { client: { select: { orderNumber: true } } },
  });

  // An order number, when supplied, must match — it is a second factor for
  // anyone who has got hold of the inbox but not the paperwork.
  const orderMatches =
    !orderNumber || user?.client?.orderNumber === normaliseOrderNumber(orderNumber);

  if (user && user.role === "CLIENT" && orderMatches) {
    const code = generateLoginCode();
    await issueLoginCode(user.id, code);
    await sendEmail(
      email,
      signInCodeEmail({ name: user.name, code, orderNumber: user.client?.orderNumber }),
    );
  }

  return {
    stage: "verify",
    email,
    notice: `If that address is on file, a six-digit code is on its way to ${email}. It expires in fifteen minutes.`,
  };
}

/** Step two: exchange the code for a session. */
export async function verifySignInCode(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ip = await clientIp();
  if (!checkRateLimit(`signin-verify:${ip}`, { max: 12, windowMs: 15 * 60_000 }).ok) {
    return { stage: "verify", error: "Too many attempts. Give it fifteen minutes." };
  }

  const parsed = signInVerifySchema.safeParse({
    email: formData.get("email"),
    code: formData.get("code"),
  });

  if (!parsed.success) {
    return {
      stage: "verify",
      email: String(formData.get("email") ?? ""),
      error: parsed.error.issues[0]?.message ?? "Check the code and try again.",
    };
  }

  const { email, code } = parsed.data;
  const user = await db.user.findUnique({ where: { email } });

  if (!user || user.role !== "CLIENT") {
    return { stage: "verify", email, error: "That code didn't work. Request a new one." };
  }

  const result = await consumeLoginCode(user.id, code);

  if (!result.ok) {
    const messages = {
      invalid: "That code didn't work. Check the digits and try again.",
      expired: "That code has expired. Request a fresh one.",
      locked: "Too many wrong codes. Request a new one to start again.",
    };
    return { stage: "verify", email, error: messages[result.reason] };
  }

  await createSession({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    clientId: user.clientId,
    tokenVersion: user.tokenVersion,
  });

  await db.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
  resetRateLimit(`signin-verify:${ip}`);

  redirect("/dashboard");
}

/** Studio sign-in. Password only — admins are few and known. */
export async function adminSignIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ip = await clientIp();
  if (!checkRateLimit(`admin-signin:${ip}`, { max: 10, windowMs: 15 * 60_000 }).ok) {
    return { error: "Too many attempts. Give it fifteen minutes." };
  }

  const parsed = adminSignInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check those details." };
  }

  const user = await db.user.findUnique({ where: { email: parsed.data.email } });

  // Same message either way — a distinct "no such user" leaks valid addresses.
  const invalid = { error: "Those details don't match." };

  if (!user || user.role !== "ADMIN" || !user.passwordHash) {
    // Burn comparable time so response latency doesn't answer the question.
    await verifyPassword(parsed.data.password, "scrypt$32768$00$00");
    return invalid;
  }

  if (!(await verifyPassword(parsed.data.password, user.passwordHash))) return invalid;

  await createSession({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    clientId: user.clientId,
    tokenVersion: user.tokenVersion,
  });

  await db.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
  resetRateLimit(`admin-signin:${ip}`);

  redirect("/admin");
}

export async function signOut() {
  await destroySession();
  redirect("/");
}
