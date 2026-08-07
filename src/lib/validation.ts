import { z } from "zod";

import { isSupportedTimezone } from "@/lib/availability";
import { normaliseOrderNumber } from "@/lib/order-number";

const trimmed = (max: number) => z.string().trim().max(max);

const requiredText = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, min === 1 ? `${label} is required.` : `${label} needs at least ${min} characters.`)
    .max(max, `${label} must be under ${max} characters.`);

/** Accepts "acme.co.uk" as readily as "https://acme.co.uk". */
const looseUrl = z
  .string()
  .trim()
  .transform((value) => (value && !/^https?:\/\//i.test(value) ? `https://${value}` : value))
  .refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return Boolean(url.hostname.includes("."));
    } catch {
      return false;
    }
  }, "That doesn't look like a web address.");

export const PAGE_OPTIONS = [
  "Home",
  "About",
  "Services",
  "Portfolio / Work",
  "Case studies",
  "Pricing",
  "Team",
  "Testimonials",
  "Blog / Journal",
  "FAQ",
  "Contact",
  "Booking",
  "Shop",
  "Careers",
  "Legal & policies",
] as const;

export const FEATURE_OPTIONS = [
  "Contact forms",
  "Online booking",
  "E-commerce / payments",
  "Client login area",
  "Content management",
  "Blog / news",
  "Newsletter signup",
  "Live chat",
  "Multi-language",
  "Search",
  "Reviews & testimonials",
  "Maps & locations",
  "CRM integration",
  "Analytics dashboard",
  "Accessibility (WCAG AA)",
] as const;

export const BUSINESS_TYPES = [
  "Professional services",
  "Trades & construction",
  "Hospitality & food",
  "Health & wellbeing",
  "Retail & e-commerce",
  "Property & lettings",
  "Creative & media",
  "Technology & software",
  "Education & training",
  "Charity & non-profit",
  "Manufacturing & industrial",
  "Other",
] as const;

// ─── Step 1: who you are ─────────────────────────────────────────────────────

export const contactStepSchema = z.object({
  contactName: requiredText("Your name", 2, 120),
  businessName: requiredText("Business name", 1, 160),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address."),
  phone: requiredText("Phone number", 6, 40),
  website: looseUrl.optional().or(z.literal("")),
  businessType: z.enum(BUSINESS_TYPES, { message: "Please choose the closest match." }),
});

// ─── Step 2: the brief ───────────────────────────────────────────────────────

export const briefStepSchema = z.object({
  whatBusinessDoes: requiredText("This answer", 20, 2000),
  dreamWebsite: requiredText("This answer", 20, 3000),
  competitors: trimmed(1500).optional().or(z.literal("")),
  inspirationUrls: z.array(looseUrl).max(8, "Eight references is plenty.").default([]),
});

// ─── Step 3: scope ───────────────────────────────────────────────────────────

export const scopeStepSchema = z.object({
  requiredFeatures: z.array(z.string().trim().max(80)).max(20).default([]),
  pagesRequired: z.array(z.string().trim().max(80)).max(30).default([]),
  addOnsInterestedIn: z.array(z.string().trim().max(60)).max(12).default([]),
  hostingPreference: z.enum(["SELF_HOSTED", "MANAGED", "UNDECIDED"]).default("UNDECIDED"),
});

// ─── Step 4: practicalities ──────────────────────────────────────────────────

export const practicalStepSchema = z.object({
  budgetBand: z.enum(["UNDER_2K", "BAND_2K_5K", "BAND_5K_10K", "BAND_10K_20K", "OVER_20K", "UNSURE"]),
  contactPreference: z.enum(["EMAIL", "PHONE", "VIDEO_CALL", "WHATSAPP"]),
  additionalNotes: trimmed(2000).optional().or(z.literal("")),
});

// ─── Step 5: the appointment ─────────────────────────────────────────────────

export const appointmentStepSchema = z.object({
  slotStart: z.string().datetime({ message: "Please choose a time." }),
  timezone: z
    .string()
    .trim()
    .refine(isSupportedTimezone, "We don't recognise that timezone."),
});

/** Uploaded inspiration files, described client-side before they are sent. */
export const uploadDescriptorSchema = z.object({
  name: trimmed(255),
  mimeType: trimmed(120),
  sizeBytes: z.number().int().nonnegative(),
  url: z.string().url(),
  driveFileId: z.string().optional(),
});

export const bookingSchema = contactStepSchema
  .merge(briefStepSchema)
  .merge(scopeStepSchema)
  .merge(practicalStepSchema)
  .merge(appointmentStepSchema)
  .extend({
    uploads: z.array(uploadDescriptorSchema).max(10).default([]),
    /** Honeypot — must stay empty. Real users never see this field. */
    company_website_hp: z.string().max(0).optional().or(z.literal("")),
    consent: z.literal(true, { message: "Please confirm you're happy for us to be in touch." }),
  });

export type BookingInput = z.infer<typeof bookingSchema>;

// ─── Portal & admin ──────────────────────────────────────────────────────────

export const signInRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address."),
  orderNumber: z
    .string()
    .trim()
    .transform(normaliseOrderNumber)
    .refine((v) => v.length === 0 || /^HLD-[A-Z0-9]{6}$/.test(v), "That order number doesn't look right.")
    .optional()
    .or(z.literal("")),
});

export const signInVerifySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code: z.string().trim().regex(/^\d{6}$/, "Your code is six digits."),
});

export const adminSignInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address."),
  password: z.string().min(8, "Passwords are at least 8 characters."),
});

export const messageSchema = z.object({
  body: requiredText("Message", 1, 5000),
});

export const rescheduleSchema = z.object({
  appointmentId: z.string().min(1),
  slotStart: z.string().datetime(),
  timezone: z.string().refine(isSupportedTimezone),
});

export const cancelSchema = z.object({
  appointmentId: z.string().min(1),
  reason: trimmed(500).optional().or(z.literal("")),
});

export const changeRequestSchema = z.object({
  title: requiredText("Title", 3, 160),
  description: requiredText("Description", 10, 4000),
});

export const changeTypeSchema = z.object({
  name: requiredText("Name", 2, 120),
  description: trimmed(600).optional().or(z.literal("")),
  category: requiredText("Category", 2, 60),
  pricePence: z.coerce.number().int().min(0).max(100_000_00),
  estimatedHours: z.coerce.number().min(0).max(500),
  active: z.coerce.boolean().default(true),
});

export const invoiceSchema = z.object({
  clientId: z.string().min(1),
  kind: z.enum(["PROJECT", "HOSTING", "MAINTENANCE", "CHANGE_REQUEST", "ADD_ON"]),
  description: requiredText("Description", 3, 300),
  amountPence: z.coerce.number().int().min(0),
  status: z.enum(["DRAFT", "SENT", "PAID", "OVERDUE", "VOID"]).default("DRAFT"),
  externalUrl: looseUrl.optional().or(z.literal("")),
  externalRef: trimmed(120).optional().or(z.literal("")),
  dueAt: z.string().optional().or(z.literal("")),
  notes: trimmed(2000).optional().or(z.literal("")),
});

/** Turns a ZodError into `{ field: message }` for inline form rendering. */
export function fieldErrors(error: z.ZodError) {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    result[key] ??= issue.message;
  }
  return result;
}
