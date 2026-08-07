/**
 * Seed.
 *
 * Sets up the things a new studio genuinely needs on day one, and nothing else:
 *
 *   · the admin account
 *   · published booking hours
 *   · the billable change-type catalogue
 *
 * It deliberately creates **no clients, projects, invoices or hosting
 * accounts**. An earlier version of this file invented a dozen businesses with
 * names, phone numbers, revenue figures and testimonials to make the dashboard
 * look busy. That data would have been indistinguishable from real records once
 * it was in the database — a genuine hazard for anyone reconciling accounts or
 * emailing a client list, and a lie on any screenshot taken of it.
 *
 * An empty console is the true state of a business that hasn't traded yet, and
 * every screen is built to handle it. The first real row arrives the moment
 * somebody submits the booking form.
 *
 * Safe to run repeatedly.
 */
import { PrismaClient } from "@prisma/client";

import { hashPassword } from "../src/lib/password";
import { DEFAULT_AVAILABILITY } from "../src/lib/availability";

const db = new PrismaClient();

/**
 * Standard billable work, priced. These are the studio's own rate card — a
 * commercial decision, not a claim about anything — and the change-triage
 * console pre-fills quotes from it. Edit the prices to suit.
 */
const CHANGE_TYPES = [
  { name: "New page — design and build", category: "Design", pricePence: 450_00, estimatedHours: 6 },
  { name: "Redesign existing section", category: "Design", pricePence: 380_00, estimatedHours: 5 },
  { name: "New feature — small", category: "Development", pricePence: 650_00, estimatedHours: 8 },
  { name: "New feature — substantial", category: "Development", pricePence: 1_800_00, estimatedHours: 22 },
  { name: "Third-party API integration", category: "Development", pricePence: 1_200_00, estimatedHours: 14 },
  { name: "Full layout overhaul", category: "Design", pricePence: 2_400_00, estimatedHours: 30 },
  { name: "Content model change", category: "Development", pricePence: 550_00, estimatedHours: 7 },
  { name: "Performance and SEO audit", category: "Optimisation", pricePence: 400_00, estimatedHours: 5 },
  { name: "Additional language", category: "Content", pricePence: 900_00, estimatedHours: 11 },
  { name: "Photography direction day", category: "Art direction", pricePence: 1_100_00, estimatedHours: 8 },
];

async function main() {
  const email = process.env.ADMIN_EMAIL ?? "studio@halden.co.uk";
  const password = process.env.ADMIN_PASSWORD;

  if (!password) {
    throw new Error(
      "ADMIN_PASSWORD is not set. Add it to .env before seeding — there is no default, " +
        "because a known default password on a live admin console is a breach waiting to happen.",
    );
  }

  // ── Admin account ────────────────────────────────────────────────────────
  console.log("Seeding admin account…");
  await db.user.upsert({
    where: { email },
    create: {
      email,
      name: process.env.ADMIN_NAME ?? "Halden Studio",
      role: "ADMIN",
      passwordHash: await hashPassword(password),
    },
    // Re-running resets the password but never touches an existing session
    // version, so signed-in sessions survive a reseed.
    update: { passwordHash: await hashPassword(password), role: "ADMIN" },
  });

  // ── Published booking hours ──────────────────────────────────────────────
  // Weekdays 18:00–20:00, weekends 10:00–21:00. Change them in the admin
  // console under Availability, or edit DEFAULT_AVAILABILITY.
  console.log("Seeding availability…");
  for (const rule of DEFAULT_AVAILABILITY) {
    await db.availabilityRule.upsert({
      where: {
        dayOfWeek_startMinute_endMinute: {
          dayOfWeek: rule.dayOfWeek,
          startMinute: rule.startMinute,
          endMinute: rule.endMinute,
        },
      },
      create: { ...rule, active: true },
      update: { active: true },
    });
  }

  // ── Change catalogue ─────────────────────────────────────────────────────
  console.log("Seeding change catalogue…");
  for (const type of CHANGE_TYPES) {
    await db.changeType.upsert({
      where: { name: type.name },
      create: { ...type, tier: "MAJOR_BILLABLE", active: true },
      update: {},
    });
  }

  const counts = {
    admins: await db.user.count({ where: { role: "ADMIN" } }),
    availabilityRules: await db.availabilityRule.count(),
    changeTypes: await db.changeType.count(),
    clients: await db.client.count(),
  };

  console.log("\nDone:", counts);
  console.log(`\nAdmin sign-in: ${email}`);
  console.log(
    "No client data was created. The console is empty because the studio hasn't\n" +
      "traded yet — the first record appears when someone submits the booking form.\n",
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
