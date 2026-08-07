import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/**
 * The marketing site must render without a database — it is fully static and a
 * Postgres outage should never take the shopfront down. Data-backed surfaces
 * wrap their queries in this so they can degrade to an honest empty state.
 */
export async function tryQuery<T>(query: () => Promise<T>, fallback: T): Promise<T> {
  if (!process.env.DATABASE_URL) return fallback;
  try {
    return await query();
  } catch (error) {
    console.error("[db] query failed, falling back:", error);
    return fallback;
  }
}

export const isDatabaseConfigured = () => Boolean(process.env.DATABASE_URL);
