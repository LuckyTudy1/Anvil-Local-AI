import "server-only";

import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";

import { db } from "@/lib/db";
import type { Role } from "@prisma/client";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

const SESSION_COOKIE = "halden_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const LOGIN_CODE_TTL_MINUTES = 15;
const MAX_CODE_ATTEMPTS = 5;

export type SessionUser = {
  userId: string;
  email: string;
  name: string;
  role: Role;
  clientId: string | null;
  tokenVersion: number;
};

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 24) {
    throw new Error(
      "AUTH_SECRET is missing or too short. Generate one with: openssl rand -base64 48",
    );
  }
  return new TextEncoder().encode(value);
}

// ─── Password hashing (admins only) ──────────────────────────────────────────

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const derived = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

// ─── Sign-in codes (clients) ─────────────────────────────────────────────────

const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");

export async function issueLoginCode(userId: string, code: string) {
  // Only one live code per user — issuing a new one retires the old.
  await db.loginCode.updateMany({
    where: { userId, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  await db.loginCode.create({
    data: {
      userId,
      codeHash: hashCode(code),
      expiresAt: new Date(Date.now() + LOGIN_CODE_TTL_MINUTES * 60_000),
    },
  });
}

export type CodeResult = { ok: true } | { ok: false; reason: "invalid" | "expired" | "locked" };

export async function consumeLoginCode(userId: string, code: string): Promise<CodeResult> {
  const record = await db.loginCode.findFirst({
    where: { userId, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!record) return { ok: false, reason: "invalid" };
  if (record.attempts >= MAX_CODE_ATTEMPTS) return { ok: false, reason: "locked" };
  if (record.expiresAt < new Date()) return { ok: false, reason: "expired" };

  const supplied = Buffer.from(hashCode(code));
  const expected = Buffer.from(record.codeHash);
  const matches = supplied.length === expected.length && timingSafeEqual(supplied, expected);

  if (!matches) {
    await db.loginCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, reason: "invalid" };
  }

  await db.loginCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });
  return { ok: true };
}

// ─── Sessions ────────────────────────────────────────────────────────────────

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt()
    .setIssuer("halden")
    .setAudience("halden-portal")
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secret());

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/**
 * Reads and verifies the session. The `tokenVersion` check means revoking
 * access is a single database write — every issued token for that user dies.
 */
export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secret(), {
      issuer: "halden",
      audience: "halden-portal",
    });
    const session = payload as unknown as SessionUser;

    const user = await db.user.findUnique({
      where: { id: session.userId },
      select: { tokenVersion: true, role: true, clientId: true, email: true, name: true },
    });
    if (!user || user.tokenVersion !== session.tokenVersion) return null;

    return {
      userId: session.userId,
      email: user.email,
      name: user.name,
      role: user.role,
      clientId: user.clientId,
      tokenVersion: user.tokenVersion,
    };
  } catch {
    return null;
  }
}

/** Route guard for the client portal. Redirects rather than throwing. */
export async function requireClient() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  // An admin visiting the portal is sent to their own surface rather than
  // silently seeing an empty client dashboard.
  if (session.role !== "CLIENT" || !session.clientId) redirect("/admin");
  return session as SessionUser & { clientId: string };
}

/** Route guard for the studio admin. */
export async function requireAdmin() {
  const session = await getSession();
  if (!session) redirect("/admin/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");
  return session;
}

/**
 * Ownership check. Every portal query must pass through this — a signed-in
 * client must never be able to read another client's record by changing an id
 * in the URL.
 */
export function assertOwnsClient(session: SessionUser, clientId: string) {
  if (session.role === "ADMIN") return;
  if (session.clientId !== clientId) {
    throw new Error("Forbidden: session does not own this client record");
  }
}
