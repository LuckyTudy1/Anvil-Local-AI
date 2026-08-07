import type { BudgetBand, HostingPlan } from "@prisma/client";

/**
 * Commercial model.
 *
 * Halden never takes payment on this platform. These figures exist to set
 * expectations on the marketing site and to pre-fill invoices that are raised
 * in an external system. All amounts are pence.
 */

export type EngagementTier = {
  key: string;
  name: string;
  /** Indicative floor. Every project is quoted individually after discovery. */
  fromPence: number;
  toPence: number | null;
  duration: string;
  summary: string;
  suitedTo: string;
  includes: string[];
  /** The one line that separates this tier from the one below it. */
  distinction: string;
};

export const ENGAGEMENT_TIERS: EngagementTier[] = [
  {
    key: "mark",
    name: "Mark",
    fromPence: 4_500_00,
    toPence: 8_000_00,
    duration: "3–4 weeks",
    summary:
      "A precise, five-to-eight page site for a business that knows exactly who it is and needs the web to keep up.",
    suitedTo: "Established practices, studios and consultancies",
    includes: [
      "Discovery session and written strategy note",
      "Bespoke design — no template, no theme",
      "Up to 8 pages, individually composed",
      "Copy direction and editing pass",
      "Content management for the pages that change",
      "Performance, accessibility and SEO groundwork",
      "Two rounds of revisions on the preview",
    ],
    distinction: "Everything you need to look like the best firm in your postcode.",
  },
  {
    key: "keystone",
    name: "Keystone",
    fromPence: 9_500_00,
    toPence: 18_000_00,
    duration: "6–8 weeks",
    summary:
      "A full identity-led build with bespoke interaction design, editorial art direction and the systems to run it.",
    suitedTo: "Businesses where the website is the front door to revenue",
    includes: [
      "Everything in Mark",
      "Brand and art direction workstream",
      "Custom interaction and motion design",
      "Unlimited pages within an agreed structure",
      "Bespoke CMS modelled to your content",
      "Integrations — CRM, booking, payments, ERP",
      "Analytics instrumentation and conversion tracking",
      "Three rounds of revisions on the preview",
    ],
    distinction: "The site becomes an asset on the balance sheet, not a brochure.",
  },
  {
    key: "cornerstone",
    name: "Cornerstone",
    fromPence: 22_000_00,
    toPence: null,
    duration: "10–16 weeks",
    summary:
      "A platform engagement: multi-site architecture, design systems, and software that your team operates daily.",
    suitedTo: "Multi-location groups, marketplaces and funded companies",
    includes: [
      "Everything in Keystone",
      "Documented design system and component library",
      "Application work — portals, dashboards, booking engines",
      "Multi-site or multi-region architecture",
      "Team training and written handover documentation",
      "Ongoing design partnership retainer available",
      "Revisions until the direction is right",
    ],
    distinction: "We build the thing your business runs on.",
  },
];

// ─── Hosting ─────────────────────────────────────────────────────────────────

export type HostingPlanSpec = {
  key: HostingPlan;
  name: string;
  annualPence: number;
  summary: string;
  features: string[];
};

/**
 * Hosting is billed yearly, invoiced externally, and auto-renews unless
 * cancelled. Clients always buy and own their own domain — we only connect it.
 */
export const HOSTING_PLANS: HostingPlanSpec[] = [
  {
    key: "ESSENTIAL",
    name: "Essential",
    annualPence: 240_00,
    summary: "For brochure sites that need to be fast, secure and never think about again.",
    features: [
      "UK edge hosting with global CDN",
      "SSL certificate issued and auto-renewed",
      "Daily backups, 30-day retention",
      "Uptime monitoring with alerting",
      "Domain connection and DNS management",
      "Free minor changes — text, images, small fixes",
    ],
  },
  {
    key: "BUSINESS",
    name: "Business",
    annualPence: 480_00,
    summary: "For sites doing real commercial work, with forms, integrations and traffic.",
    features: [
      "Everything in Essential",
      "Staging environment for previewing changes",
      "Hourly backups, 90-day retention",
      "Form delivery and spam filtering",
      "Quarterly performance and SEO health report",
      "Priority response — same working day",
    ],
  },
  {
    key: "COMMERCE",
    name: "Commerce",
    annualPence: 960_00,
    summary: "For shops and booking systems where downtime is measured in lost orders.",
    features: [
      "Everything in Business",
      "Autoscaling capacity for campaign traffic",
      "Continuous backups with point-in-time restore",
      "Payment gateway and inventory integration support",
      "Monthly reporting call",
      "Four-hour response, seven days a week",
    ],
  },
];

export const HOSTING_PLAN_BY_KEY = Object.fromEntries(
  HOSTING_PLANS.map((plan) => [plan.key, plan]),
) as Record<HostingPlan, HostingPlanSpec>;

/** Included free with every managed-hosting account. Tracked, never billed. */
export const INCLUDED_MAINTENANCE = [
  "Text and copy edits",
  "Image and photography swaps",
  "Minor layout and spacing tweaks",
  "Bug fixes and broken link repairs",
  "Opening hours, pricing and contact updates",
  "Plugin, dependency and security patching",
];

/** Work that is quoted, approved, then invoiced externally. */
export const BILLABLE_CHANGE_EXAMPLES = [
  "New page design and build",
  "Redesigning an existing section",
  "New feature development",
  "Third-party API integration",
  "Full layout overhaul",
  "Migration to a new content model",
];

// ─── Add-ons ─────────────────────────────────────────────────────────────────

export type AddOn = {
  key: string;
  label: string;
  description: string;
  fromPence: number;
  /** Some add-ons are annual (hosting, support); most are one-off. */
  cadence: "one-off" | "annual";
};

export const ADD_ONS: AddOn[] = [
  {
    key: "managed-hosting",
    label: "Managed hosting",
    description: "We host, monitor, back up and patch the site. Billed yearly by invoice.",
    fromPence: 240_00,
    cadence: "annual",
  },
  {
    key: "maintenance",
    label: "Maintenance cover",
    description: "Included free with hosting. Minor changes handled within two working days.",
    fromPence: 0,
    cadence: "annual",
  },
  {
    key: "seo",
    label: "Search foundations",
    description: "Technical audit, schema, indexation strategy and a 12-month content plan.",
    fromPence: 1_200_00,
    cadence: "one-off",
  },
  {
    key: "copywriting",
    label: "Copywriting",
    description: "Interviews, messaging hierarchy and finished page copy written by a human.",
    fromPence: 1_800_00,
    cadence: "one-off",
  },
  {
    key: "branding",
    label: "Brand identity",
    description: "Logotype, palette, type system and a written set of usage rules.",
    fromPence: 3_500_00,
    cadence: "one-off",
  },
  {
    key: "extra-pages",
    label: "Additional pages",
    description: "Composed individually, in keeping with the rest of the site.",
    fromPence: 350_00,
    cadence: "one-off",
  },
  {
    key: "analytics",
    label: "Analytics and reporting",
    description: "Privacy-first analytics, conversion events and a dashboard you'll actually read.",
    fromPence: 650_00,
    cadence: "one-off",
  },
  {
    key: "priority-support",
    label: "Priority support",
    description: "Four-hour response, seven days a week, with a named contact.",
    fromPence: 900_00,
    cadence: "annual",
  },
];

export const ADD_ON_BY_KEY = Object.fromEntries(ADD_ONS.map((a) => [a.key, a])) as Record<string, AddOn>;

// ─── Budget bands ────────────────────────────────────────────────────────────

export const BUDGET_BANDS: Array<{ value: BudgetBand; label: string; note?: string }> = [
  { value: "UNDER_2K", label: "Under £2,000", note: "We'll be honest about fit" },
  { value: "BAND_2K_5K", label: "£2,000 – £5,000" },
  { value: "BAND_5K_10K", label: "£5,000 – £10,000" },
  { value: "BAND_10K_20K", label: "£10,000 – £20,000" },
  { value: "OVER_20K", label: "£20,000+" },
  { value: "UNSURE", label: "Not sure yet", note: "Perfectly fine — we'll guide you" },
];

export const BUDGET_BAND_LABEL = Object.fromEntries(
  BUDGET_BANDS.map((b) => [b.value, b.label]),
) as Record<BudgetBand, string>;

/** Midpoint estimate used only for pipeline forecasting in the admin console. */
export const BUDGET_BAND_MIDPOINT: Record<BudgetBand, number> = {
  UNDER_2K: 1_500_00,
  BAND_2K_5K: 3_500_00,
  BAND_5K_10K: 7_500_00,
  BAND_10K_20K: 15_000_00,
  OVER_20K: 28_000_00,
  UNSURE: 5_000_00,
};

/**
 * Suggested renewal for next year's hosting. Rises with the amount of billable
 * work a client generated — heavy accounts cost more to carry — but is capped
 * so nobody opens an invoice to a nasty surprise.
 */
export function suggestRenewalPence(currentAnnualPence: number, billableChangesPence: number) {
  const inflation = 1.04;
  const loadFactor = billableChangesPence > 200_000 ? 1.15 : billableChangesPence > 50_000 ? 1.08 : 1;
  const raw = currentAnnualPence * inflation * loadFactor;
  const capped = Math.min(raw, currentAnnualPence * 1.25);
  // Round to the nearest whole pound.
  return Math.round(capped / 100) * 100;
}
