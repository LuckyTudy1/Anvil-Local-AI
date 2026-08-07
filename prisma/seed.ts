/**
 * Seed.
 *
 * Produces a studio mid-flight rather than an empty shell: clients at every
 * pipeline stage, two years of hosting renewals, a maintenance backlog with
 * both free and billable work, and enough invoice history for the annual
 * reports and analytics to have something true to say.
 *
 * Safe to run repeatedly — it clears its own data first.
 */
import { PrismaClient, type ChangeStatus, type HostingPlan, type ProjectStage } from "@prisma/client";

import { hashPassword } from "../src/lib/password";
import { HOSTING_PLAN_BY_KEY, suggestRenewalPence } from "../src/lib/pricing";
import {
  generateAppointmentReference,
  generateChangeReference,
  generateHostingReference,
  generateInvoiceReference,
  generateOrderNumber,
  generateProjectReference,
} from "../src/lib/references";
import { DEFAULT_AVAILABILITY } from "../src/lib/availability";

const db = new PrismaClient();

const now = new Date();
const year = now.getUTCFullYear();
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const daysAhead = (n: number) => new Date(now.getTime() + n * 86_400_000);

/** Next occurrence of a studio-hours slot, n days out. */
function slotAt(daysOut: number, hour: number) {
  const date = daysAhead(daysOut);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
}

type Blueprint = {
  business: string;
  contact: string;
  email: string;
  phone: string;
  sector: string;
  stage: ProjectStage;
  status: "ENQUIRY" | "ACTIVE" | "DELIVERED" | "RETAINED" | "DORMANT" | "LOST";
  budget: "UNDER_2K" | "BAND_2K_5K" | "BAND_5K_10K" | "BAND_10K_20K" | "OVER_20K" | "UNSURE";
  agreedPence?: number;
  hosting?: { plan: HostingPlan; startedMonthsAgo: number; domain: string };
  brief: { does: string; dream: string };
  createdDaysAgo: number;
};

const BLUEPRINTS: Blueprint[] = [
  {
    business: "Fenwick & Clarke",
    contact: "Marianne Clarke",
    email: "marianne@fenwickclarke.co.uk",
    phone: "01225 447 219",
    sector: "Professional services",
    stage: "LIVE",
    status: "RETAINED",
    budget: "BAND_10K_20K",
    agreedPence: 14_200_00,
    hosting: { plan: "BUSINESS", startedMonthsAgo: 14, domain: "fenwickclarke.co.uk" },
    brief: {
      does: "Chartered surveying practice specialising in listed and historic buildings across the south west. Founded 1931. Four partners, eleven staff.",
      dream: "Something that looks like we have been going for ninety years without looking old-fashioned. We have an archive of measured drawings nobody has ever seen.",
    },
    createdDaysAgo: 460,
  },
  {
    business: "The Salt Room",
    contact: "Dev Aggarwal",
    email: "dev@thesaltroom.co.uk",
    phone: "01273 908 114",
    sector: "Hospitality & food",
    stage: "LIVE",
    status: "RETAINED",
    budget: "BAND_10K_20K",
    agreedPence: 16_800_00,
    hosting: { plan: "COMMERCE", startedMonthsAgo: 9, domain: "thesaltroom.co.uk" },
    brief: {
      does: "Three restaurants in Brighton — seafood led, mid-to-upper price point. About 140 covers a night across the group.",
      dream: "A site that fills our quiet nights. Saturdays look after themselves; Tuesdays are killing us.",
    },
    createdDaysAgo: 320,
  },
  {
    business: "Ridgeway Timber",
    contact: "Tom Ridgeway",
    email: "tom@ridgewaytimber.co.uk",
    phone: "01432 810 556",
    sector: "Manufacturing & industrial",
    stage: "LIVE",
    status: "RETAINED",
    budget: "OVER_20K",
    agreedPence: 31_500_00,
    hosting: { plan: "COMMERCE", startedMonthsAgo: 20, domain: "ridgewaytimber.co.uk" },
    brief: {
      does: "Sawmill and timber merchant in Herefordshire. Around 4,000 product lines, mostly trade customers on account.",
      dream: "Honestly not sure we need a website. We need the phone to stop ringing with the same eleven questions.",
    },
    createdDaysAgo: 620,
  },
  {
    business: "Aubrey Fine Bindery",
    contact: "Isla Aubrey",
    email: "isla@aubreybindery.co.uk",
    phone: "0131 556 2087",
    sector: "Creative & media",
    stage: "LIVE",
    status: "RETAINED",
    budget: "BAND_5K_10K",
    agreedPence: 6_400_00,
    hosting: { plan: "ESSENTIAL", startedMonthsAgo: 26, domain: "aubreybindery.co.uk" },
    brief: {
      does: "Hand bookbinding and paper conservation. Work for two national collections plus private commissions.",
      dream: "People cannot see why a binding costs four thousand pounds. I need them to see the work.",
    },
    createdDaysAgo: 780,
  },
  {
    business: "Loxley Dental",
    contact: "Priya Raman",
    email: "priya@loxleydental.co.uk",
    phone: "0114 220 9931",
    sector: "Health & wellbeing",
    stage: "LIVE",
    status: "RETAINED",
    budget: "BAND_5K_10K",
    agreedPence: 7_900_00,
    hosting: { plan: "BUSINESS", startedMonthsAgo: 33, domain: "loxleydental.co.uk" },
    brief: {
      does: "Two-surgery private dental practice in Sheffield. Cosmetic and implant work, mostly referral.",
      dream: "Calm. Everything in our sector looks like a leaflet from 2006.",
    },
    createdDaysAgo: 1010,
  },
  {
    business: "North Face Roofing",
    contact: "Ewan Traill",
    email: "ewan@northfaceroofing.co.uk",
    phone: "0191 447 3320",
    sector: "Trades & construction",
    stage: "HANDOVER",
    status: "DELIVERED",
    budget: "BAND_2K_5K",
    agreedPence: 4_950_00,
    brief: {
      does: "Commercial and domestic roofing across Tyne and Wear. Eight vans, twenty-two staff.",
      dream: "We want to stop being priced against two blokes with a ladder.",
    },
    createdDaysAgo: 96,
  },
  {
    business: "Marchmont Legal",
    contact: "Alice Bowden",
    email: "abowden@marchmontlegal.co.uk",
    phone: "0161 302 7744",
    sector: "Professional services",
    stage: "FINAL_REVIEW",
    status: "ACTIVE",
    budget: "BAND_10K_20K",
    agreedPence: 12_400_00,
    brief: {
      does: "Boutique commercial law firm, Manchester. Employment and IP, mostly SME clients.",
      dream: "Serious without being stuffy. Our current site was built by a client as a favour in 2014.",
    },
    createdDaysAgo: 58,
  },
  {
    business: "Hartwell & Vane",
    contact: "Josh Vane",
    email: "josh@hartwellvane.com",
    phone: "020 7946 0812",
    sector: "Retail & e-commerce",
    stage: "PREVIEW",
    status: "ACTIVE",
    budget: "OVER_20K",
    brief: {
      does: "Men's tailoring and ready-to-wear. One Marylebone shop, growing online.",
      dream: "The online experience should feel like walking into the shop. At the moment it feels like a spreadsheet.",
    },
    createdDaysAgo: 34,
  },
  {
    business: "Kestrel Physiotherapy",
    contact: "Nadia Osman",
    email: "nadia@kestrelphysio.co.uk",
    phone: "0117 325 4180",
    sector: "Health & wellbeing",
    stage: "BUILD",
    status: "ACTIVE",
    budget: "BAND_5K_10K",
    brief: {
      does: "Sports physiotherapy clinic in Bristol. Four practitioners, heavy on running and cycling injuries.",
      dream: "Online booking that actually works, and something that explains why we are not a massage place.",
    },
    createdDaysAgo: 21,
  },
  {
    business: "Cairn & Co Distillery",
    contact: "Struan MacLeod",
    email: "struan@cairnandco.scot",
    phone: "01463 719 220",
    sector: "Retail & e-commerce",
    stage: "DESIGN",
    status: "ACTIVE",
    budget: "BAND_10K_20K",
    brief: {
      does: "Small-batch gin and whisky distillery near Inverness. Trade plus direct-to-consumer.",
      dream: "Something with weather in it. Everyone in Scottish spirits uses the same three stock photographs of heather.",
    },
    createdDaysAgo: 12,
  },
  {
    business: "Bramley Lettings",
    contact: "Chris Nolan",
    email: "chris@bramleylettings.co.uk",
    phone: "0113 887 2210",
    sector: "Property & lettings",
    stage: "DISCOVERY",
    status: "ACTIVE",
    budget: "BAND_5K_10K",
    brief: {
      does: "Letting agency covering north Leeds. About 340 managed properties.",
      dream: "Tenants should be able to do everything themselves. Right now everything is an email to Chris.",
    },
    createdDaysAgo: 5,
  },
  {
    business: "Wren & Ash Furniture",
    contact: "Sophie Ashworth",
    email: "sophie@wrenandash.co.uk",
    phone: "01394 448 116",
    sector: "Creative & media",
    stage: "BRIEF",
    status: "ENQUIRY",
    budget: "UNSURE",
    brief: {
      does: "Bespoke furniture maker in Suffolk. Commissions for private clients and a few interior designers.",
      dream: "I do not really know. I know the current one is embarrassing and I avoid sending people to it.",
    },
    createdDaysAgo: 1,
  },
];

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

const MINOR_CHANGES = [
  "Update opening hours for the bank holiday",
  "Swap the hero photograph",
  "Correct a typo on the services page",
  "Update the team page — Dan has left",
  "Fix broken link on the contact page",
  "New price list PDF",
  "Christmas closure notice",
  "Update the phone number in the footer",
];

const MAJOR_CHANGES = [
  "Add a careers section with application form",
  "Integrate the new CRM",
  "Redesign the homepage hero",
  "Build a downloadable spec-sheet library",
  "Add online deposit payments via the invoicing system",
];

async function main() {
  console.log("Clearing existing data…");
  // Order matters — children before parents.
  await db.appointmentReminder.deleteMany();
  await db.changeRequest.deleteMany();
  await db.invoice.deleteMany();
  await db.domain.deleteMany();
  await db.hostingAccount.deleteMany();
  await db.annualReport.deleteMany();
  await db.message.deleteMany();
  await db.fileAsset.deleteMany();
  await db.appointment.deleteMany();
  await db.projectAddOn.deleteMany();
  await db.project.deleteMany();
  await db.activityLog.deleteMany();
  await db.brief.deleteMany();
  await db.loginCode.deleteMany();
  await db.user.deleteMany();
  await db.client.deleteMany();
  await db.changeType.deleteMany();
  await db.availabilityRule.deleteMany();
  await db.availabilityBlock.deleteMany();
  await db.emailLog.deleteMany();

  // ── Studio configuration ───────────────────────────────────────────────
  console.log("Seeding availability…");
  await db.availabilityRule.createMany({ data: DEFAULT_AVAILABILITY });

  await db.availabilityBlock.create({
    data: {
      startsAt: daysAhead(17),
      endsAt: daysAhead(24),
      reason: "Studio closed — annual leave",
    },
  });

  console.log("Seeding admin…");
  await db.user.create({
    data: {
      email: process.env.ADMIN_EMAIL ?? "studio@halden.co.uk",
      name: process.env.ADMIN_NAME ?? "Halden Studio",
      role: "ADMIN",
      passwordHash: await hashPassword(process.env.ADMIN_PASSWORD ?? "change-this-in-production"),
    },
  });

  console.log("Seeding change catalogue…");
  const changeTypes = await Promise.all(
    CHANGE_TYPES.map((type) =>
      db.changeType.create({ data: { ...type, tier: "MAJOR_BILLABLE", active: true } }),
    ),
  );

  // ── Clients ────────────────────────────────────────────────────────────
  console.log("Seeding clients…");
  let discoveryIndex = 0;

  for (const [index, blueprint] of BLUEPRINTS.entries()) {
    const orderNumber = generateOrderNumber();
    const createdAt = daysAgo(blueprint.createdDaysAgo);

    const client = await db.client.create({
      data: {
        orderNumber,
        contactName: blueprint.contact,
        businessName: blueprint.business,
        email: blueprint.email,
        phone: blueprint.phone,
        website: `https://${blueprint.business.toLowerCase().replace(/[^a-z]+/g, "")}.co.uk`,
        businessType: blueprint.sector,
        status: blueprint.status,
        budgetBand: blueprint.budget,
        contactPreference: index % 3 === 0 ? "PHONE" : "EMAIL",
        createdAt,
        internalNotes:
          index === 6
            ? "Alice is the decision maker but Rob (senior partner) signs off spend over £10k. Loop him in before the final review."
            : null,
        brief: {
          create: {
            whatBusinessDoes: blueprint.brief.does,
            dreamWebsite: blueprint.brief.dream,
            competitors: "Named a couple on the call — see discovery notes.",
            inspirationUrls: ["https://stripe.com", "https://linear.app"],
            requiredFeatures: ["Contact forms", "Content management", "Accessibility (WCAG AA)"],
            pagesRequired: ["Home", "About", "Services", "Contact"],
            addOnsInterestedIn: index % 2 === 0 ? ["seo", "copywriting"] : [],
            hostingPreference: blueprint.hosting ? "MANAGED" : "UNDECIDED",
            createdAt,
          },
        },
      },
    });

    await db.user.create({
      data: {
        email: blueprint.email,
        name: blueprint.contact,
        role: "CLIENT",
        clientId: client.id,
        createdAt,
      },
    });

    const project = await db.project.create({
      data: {
        reference: generateProjectReference(orderNumber, 1),
        title: `${blueprint.business} — website`,
        clientId: client.id,
        stage: blueprint.stage,
        status: blueprint.stage === "LIVE" || blueprint.stage === "HANDOVER" ? "COMPLETED" : "ACTIVE",
        quotedPence: blueprint.agreedPence,
        agreedPence: blueprint.agreedPence,
        previewUrl: ["PREVIEW", "REVISIONS", "FINAL_REVIEW", "INVOICING", "HANDOVER", "LIVE"].includes(
          blueprint.stage,
        )
          ? `https://preview.halden.co.uk/${orderNumber.toLowerCase()}`
          : null,
        liveUrl: blueprint.stage === "LIVE" ? `https://${blueprint.hosting?.domain ?? "example.co.uk"}` : null,
        previewReleasedAt: ["PREVIEW", "REVISIONS", "FINAL_REVIEW", "INVOICING", "HANDOVER", "LIVE"].includes(
          blueprint.stage,
        )
          ? daysAgo(blueprint.createdDaysAgo - 25)
          : null,
        approvedAt: blueprint.agreedPence ? daysAgo(blueprint.createdDaysAgo - 40) : null,
        launchedAt: blueprint.stage === "LIVE" ? daysAgo(blueprint.createdDaysAgo - 55) : null,
        createdAt,
      },
    });

    // ── Appointments ─────────────────────────────────────────────────────
    const stageOrder = [
      "BRIEF", "DISCOVERY", "DESIGN", "BUILD", "PREVIEW",
      "REVISIONS", "FINAL_REVIEW", "INVOICING", "HANDOVER", "LIVE",
    ];
    const position = stageOrder.indexOf(blueprint.stage);

    // A client sitting *at* DISCOVERY has the call ahead of them, not behind —
    // the completed record only exists from the stage after it onwards.
    if (position >= 2) {
      await db.appointment.create({
        data: {
          reference: generateAppointmentReference(orderNumber, "D", 1),
          type: "DISCOVERY",
          status: "COMPLETED",
          startsAt: daysAgo(blueprint.createdDaysAgo - 3),
          endsAt: new Date(daysAgo(blueprint.createdDaysAgo - 3).getTime() + 45 * 60_000),
          timezone: "Europe/London",
          clientId: client.id,
          projectId: project.id,
          outcomeNotes: `Good call. ${blueprint.contact} is decisive and knows the business inside out. Main risk is content — offered to write it.`,
        },
      });
    }

    if (position >= 5) {
      await db.appointment.create({
        data: {
          reference: generateAppointmentReference(orderNumber, "P", 1),
          type: "PREVIEW",
          status: "COMPLETED",
          startsAt: daysAgo(blueprint.createdDaysAgo - 26),
          endsAt: new Date(daysAgo(blueprint.createdDaysAgo - 26).getTime() + 45 * 60_000),
          timezone: "Europe/London",
          clientId: client.id,
          projectId: project.id,
          outcomeNotes: "Walked the full site. Eleven notes, all small. Nothing structural.",
        },
      });
    }

    if (position >= 6) {
      await db.appointment.create({
        data: {
          reference: generateAppointmentReference(orderNumber, "F", 1),
          type: "FINAL_REVIEW",
          status: position >= 7 ? "COMPLETED" : "SCHEDULED",
          startsAt: position >= 7 ? daysAgo(blueprint.createdDaysAgo - 42) : slotAt(3 + discoveryIndex, 18),
          endsAt:
            position >= 7
              ? new Date(daysAgo(blueprint.createdDaysAgo - 42).getTime() + 30 * 60_000)
              : new Date(slotAt(3 + discoveryIndex, 18).getTime() + 30 * 60_000),
          timezone: "Europe/London",
          clientId: client.id,
          projectId: project.id,
          outcomeNotes: position >= 7 ? `Scope confirmed. Agreed price. Invoice raised in Stripe Invoicing.` : null,
        },
      });
      if (position < 7) discoveryIndex += 1;
    }

    // Upcoming appointments for the live pipeline
    if (blueprint.stage === "DISCOVERY" || blueprint.stage === "BRIEF") {
      const start = slotAt(2 + discoveryIndex * 2, blueprint.stage === "BRIEF" ? 19 : 18);
      const appointment = await db.appointment.create({
        data: {
          reference: generateAppointmentReference(orderNumber, "D", 1),
          type: "DISCOVERY",
          status: "SCHEDULED",
          startsAt: start,
          endsAt: new Date(start.getTime() + 45 * 60_000),
          timezone: "Europe/London",
          clientId: client.id,
          projectId: project.id,
        },
      });
      await db.appointmentReminder.createMany({
        data: [
          { appointmentId: appointment.id, sendAt: new Date(start.getTime() - 24 * 3_600_000) },
          { appointmentId: appointment.id, sendAt: new Date(start.getTime() - 2 * 3_600_000) },
        ],
      });
      discoveryIndex += 1;
    }

    if (blueprint.stage === "PREVIEW" || blueprint.stage === "BUILD") {
      const start = slotAt(4 + discoveryIndex * 2, 18);
      await db.appointment.create({
        data: {
          reference: generateAppointmentReference(orderNumber, "P", 1),
          type: "PREVIEW",
          status: "SCHEDULED",
          startsAt: start,
          endsAt: new Date(start.getTime() + 45 * 60_000),
          timezone: "Europe/London",
          clientId: client.id,
          projectId: project.id,
        },
      });
      discoveryIndex += 1;
    }

    // ── Project invoice ──────────────────────────────────────────────────
    if (blueprint.agreedPence) {
      const issuedAt = daysAgo(blueprint.createdDaysAgo - 45);
      await db.invoice.create({
        data: {
          reference: generateInvoiceReference(issuedAt.getUTCFullYear()),
          kind: "PROJECT",
          status: blueprint.stage === "LIVE" ? "PAID" : "SENT",
          amountPence: blueprint.agreedPence,
          description: `Website design and build — ${blueprint.business}`,
          externalUrl: "https://invoice.stripe.com/i/example",
          externalRef: `in_${Math.random().toString(36).slice(2, 14)}`,
          issuedAt,
          dueAt: new Date(issuedAt.getTime() + 14 * 86_400_000),
          paidAt: blueprint.stage === "LIVE" ? new Date(issuedAt.getTime() + 6 * 86_400_000) : null,
          periodYear: issuedAt.getUTCFullYear(),
          clientId: client.id,
          projectId: project.id,
        },
      });
    }

    // ── Hosting, domain, renewals ────────────────────────────────────────
    if (blueprint.hosting) {
      const spec = HOSTING_PLAN_BY_KEY[blueprint.hosting.plan];
      const startedAt = daysAgo(blueprint.hosting.startedMonthsAgo * 30);
      const years = Math.floor(blueprint.hosting.startedMonthsAgo / 12);
      const renewsAt = new Date(startedAt);
      renewsAt.setUTCFullYear(renewsAt.getUTCFullYear() + years + 1);

      const hosting = await db.hostingAccount.create({
        data: {
          reference: generateHostingReference(),
          plan: blueprint.hosting.plan,
          status: "ACTIVE",
          serverStatus: index === 2 ? "DEGRADED" : "OPERATIONAL",
          serverRegion: "lon1",
          annualPence: spec.annualPence,
          startedAt,
          renewsAt,
          autoRenew: true,
          uptimePercent: index === 2 ? 99.61 : 99.98,
          lastCheckedAt: new Date(now.getTime() - 4 * 60_000),
          clientId: client.id,
          projectId: project.id,
        },
      });

      await db.domain.create({
        data: {
          name: blueprint.hosting.domain,
          registrar: index % 2 === 0 ? "Gandi" : "Namecheap",
          status: "CONNECTED",
          sslStatus: "ISSUED",
          connectedAt: startedAt,
          expiresAt: daysAhead(200 - index * 20),
          clientId: client.id,
          hostingAccountId: hosting.id,
          notes: "Registered in the client's own name. We hold DNS only.",
        },
      });

      // A renewal invoice per completed year, plus one due soon.
      for (let y = 0; y <= years; y += 1) {
        const issuedAt = new Date(startedAt);
        issuedAt.setUTCFullYear(issuedAt.getUTCFullYear() + y);
        if (issuedAt > now) continue;

        await db.invoice.create({
          data: {
            reference: generateInvoiceReference(issuedAt.getUTCFullYear()),
            kind: "HOSTING",
            status: "PAID",
            amountPence: spec.annualPence,
            description: `${spec.name} hosting — annual renewal`,
            externalUrl: "https://invoice.stripe.com/i/example",
            issuedAt,
            dueAt: new Date(issuedAt.getTime() + 14 * 86_400_000),
            paidAt: new Date(issuedAt.getTime() + 3 * 86_400_000),
            periodYear: issuedAt.getUTCFullYear(),
            clientId: client.id,
            hostingAccountId: hosting.id,
          },
        });
      }

      // One outstanding renewal, so the dashboard has something to chase.
      if (index === 4) {
        await db.invoice.create({
          data: {
            reference: generateInvoiceReference(year),
            kind: "HOSTING",
            status: "OVERDUE",
            amountPence: spec.annualPence,
            description: `${spec.name} hosting — annual renewal`,
            externalUrl: "https://invoice.stripe.com/i/example",
            issuedAt: daysAgo(38),
            dueAt: daysAgo(24),
            periodYear: year,
            clientId: client.id,
            hostingAccountId: hosting.id,
          },
        });
      }

      // ── Maintenance history ───────────────────────────────────────────
      const minorCount = 3 + (index % 4);
      for (let m = 0; m < minorCount; m += 1) {
        const requestedAt = daysAgo(10 + m * 21 + index * 3);
        const statuses: ChangeStatus[] = ["COMPLETED", "COMPLETED", "IN_PROGRESS", "REQUESTED"];
        const status = m === 0 ? statuses[2 + (index % 2)]! : "COMPLETED";
        await db.changeRequest.create({
          data: {
            reference: generateChangeReference(),
            title: MINOR_CHANGES[(m + index) % MINOR_CHANGES.length]!,
            description: "Requested from the client portal.",
            tier: "MINOR_INCLUDED",
            status,
            billable: false,
            hoursSpent: status === "COMPLETED" ? 0.25 + m * 0.1 : null,
            requestedAt,
            completedAt: status === "COMPLETED" ? new Date(requestedAt.getTime() + 86_400_000) : null,
            periodYear: requestedAt.getUTCFullYear(),
            clientId: client.id,
            projectId: project.id,
          },
        });
      }

      if (index % 2 === 0) {
        const type = changeTypes[index % changeTypes.length]!;
        const requestedAt = daysAgo(30 + index * 5);
        const completed = index !== 2;

        const invoice = completed
          ? await db.invoice.create({
              data: {
                reference: generateInvoiceReference(requestedAt.getUTCFullYear()),
                kind: "CHANGE_REQUEST",
                status: "PAID",
                amountPence: type.pricePence,
                description: type.name,
                externalUrl: "https://invoice.stripe.com/i/example",
                issuedAt: new Date(requestedAt.getTime() + 10 * 86_400_000),
                paidAt: new Date(requestedAt.getTime() + 14 * 86_400_000),
                periodYear: requestedAt.getUTCFullYear(),
                clientId: client.id,
              },
            })
          : null;

        await db.changeRequest.create({
          data: {
            reference: generateChangeReference(),
            title: MAJOR_CHANGES[index % MAJOR_CHANGES.length]!,
            description:
              "Discussed on the quarterly call. Quoted from the standard catalogue, approved by email.",
            tier: "MAJOR_BILLABLE",
            status: completed ? "COMPLETED" : "IN_PROGRESS",
            quotedPence: type.pricePence,
            hoursSpent: completed ? type.estimatedHours : type.estimatedHours / 3,
            billable: true,
            requestedAt,
            completedAt: completed ? new Date(requestedAt.getTime() + 12 * 86_400_000) : null,
            periodYear: requestedAt.getUTCFullYear(),
            clientId: client.id,
            projectId: project.id,
            changeTypeId: type.id,
            invoiceId: invoice?.id ?? null,
          },
        });
      }
    }

    // ── Messages ─────────────────────────────────────────────────────────
    if (position >= 2) {
      await db.message.createMany({
        data: [
          {
            clientId: client.id,
            authorRole: "ADMIN",
            authorName: "Halden Studio",
            body: `Hello ${blueprint.contact.split(" ")[0]} — thanks for the brief, it's genuinely one of the more useful ones we've had. I've had a first read and I'll come to the call with a few questions about how you win work at the moment.`,
            createdAt: daysAgo(blueprint.createdDaysAgo - 1),
            readAt: daysAgo(blueprint.createdDaysAgo - 1),
          },
          {
            clientId: client.id,
            authorRole: "CLIENT",
            authorName: blueprint.contact,
            body: "Perfect, looking forward to it. I've asked my business partner to sit in if that's alright.",
            createdAt: daysAgo(blueprint.createdDaysAgo - 2),
            readAt: daysAgo(blueprint.createdDaysAgo - 2),
          },
        ],
      });
    }

    await db.activityLog.create({
      data: {
        clientId: client.id,
        actorRole: "CLIENT",
        actorName: blueprint.contact,
        action: "booking.created",
        summary: `${blueprint.business} submitted a brief and booked a discovery call`,
        createdAt,
      },
    });
  }

  // ── Annual reports for the previous year ─────────────────────────────────
  console.log("Generating annual reports…");
  const retained = await db.client.findMany({
    where: { hosting: { some: {} } },
    include: { hosting: true, invoices: true, changeRequests: true },
  });

  for (const client of retained) {
    const reportYear = year - 1;
    const invoices = client.invoices.filter((invoice) => invoice.periodYear === reportYear);
    const changes = client.changeRequests.filter((change) => change.periodYear === reportYear);

    const hostingPence = invoices.filter((i) => i.kind === "HOSTING").reduce((a, i) => a + i.amountPence, 0);
    const changesPence = invoices.filter((i) => i.kind === "CHANGE_REQUEST").reduce((a, i) => a + i.amountPence, 0);
    const projectPence = invoices.filter((i) => i.kind === "PROJECT").reduce((a, i) => a + i.amountPence, 0);
    const outstanding = invoices
      .filter((i) => i.status === "SENT" || i.status === "OVERDUE")
      .reduce((a, i) => a + i.amountPence, 0);

    const account = client.hosting[0];
    if (!account) continue;

    await db.annualReport.create({
      data: {
        clientId: client.id,
        year: reportYear,
        hostingPence,
        maintenancePence: 0,
        changesPence,
        projectPence,
        totalPence: hostingPence + changesPence + projectPence,
        outstandingPence: outstanding,
        suggestedRenewalPence: suggestRenewalPence(account.annualPence, changesPence),
        minorChangesCount: changes.filter((c) => c.tier === "MINOR_INCLUDED").length,
        majorChangesCount: changes.filter((c) => c.tier === "MAJOR_BILLABLE").length,
        notes:
          changesPence > 50_000
            ? "Heavier than average year for billable work. Renewal uplift suggested."
            : null,
      },
    });
  }

  const counts = {
    clients: await db.client.count(),
    projects: await db.project.count(),
    appointments: await db.appointment.count(),
    invoices: await db.invoice.count(),
    hosting: await db.hostingAccount.count(),
    changes: await db.changeRequest.count(),
  };

  console.log("Done:", counts);
  console.log(`\nAdmin sign-in: ${process.env.ADMIN_EMAIL ?? "studio@halden.co.uk"}`);
  console.log("Client sign-in: use any client email above — the code is printed to this console.\n");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
