import { BRAND } from "@/lib/brand";
import { renderEmail, renderPlainText, type LayoutOptions } from "@/lib/email/layout";
import { HOSTING_PLAN_BY_KEY } from "@/lib/pricing";
import { formatDateLong, formatMoney, formatTime, humanise } from "@/lib/utils";
import type { AppointmentType, HostingPlan } from "@prisma/client";

export type BuiltEmail = { subject: string; html: string; text: string; template: string };

function build(template: string, subject: string, options: LayoutOptions): BuiltEmail {
  return {
    template,
    subject,
    html: renderEmail(options),
    text: renderPlainText(options),
  };
}

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? `https://${BRAND.domain}`;

const APPOINTMENT_LABEL: Record<AppointmentType, string> = {
  DISCOVERY: "Discovery call",
  PREVIEW: "Website preview",
  FINAL_REVIEW: "Final review",
};

const APPOINTMENT_PURPOSE: Record<AppointmentType, string> = {
  DISCOVERY:
    "We'll talk about your business, who you're trying to reach, and what the site actually needs to do. Bring anything you like — competitors you admire, colours you hate, a rough sketch on the back of an envelope. There's no preparation required.",
  PREVIEW:
    "We'll walk you through the first full version of your website together, page by page. This is the point to be blunt: tell us what's wrong, what's missing, and what you'd change. Every note gets written down and worked through.",
  FINAL_REVIEW:
    "We'll go through the finished website, confirm the final scope, and agree the price. Once you're happy, we'll send an invoice separately — and only then. Nothing is due before this call.",
};

// ─── Booking ─────────────────────────────────────────────────────────────────

export function bookingConfirmationEmail(input: {
  contactName: string;
  businessName: string;
  orderNumber: string;
  appointmentType: AppointmentType;
  startsAt: Date;
  timezone: string;
  meetingUrl?: string | null;
}) {
  const firstName = input.contactName.split(" ")[0];

  return build("booking-confirmation", `Your discovery call is booked — ${input.orderNumber}`, {
    eyebrow: "Booking confirmed",
    heading: `We're looking forward to it, ${firstName}.`,
    preview: `${formatDateLong(input.startsAt, input.timezone)} at ${formatTime(input.startsAt, input.timezone)}`,
    body: `
      <p style="margin:0 0 16px;">Thank you for telling us about ${escapeHtml(input.businessName)} — we've read the brief properly, and we've held a slot in the diary for you.</p>
      <p style="margin:0 0 16px;">${APPOINTMENT_PURPOSE[input.appointmentType]}</p>
      <p style="margin:0;">Your order number is <strong style="color:#17150F;">${input.orderNumber}</strong>. Keep it somewhere — it signs you into your project portal, where you can reschedule, upload files, and follow progress.</p>
    `,
    facts: [
      ["Appointment", APPOINTMENT_LABEL[input.appointmentType]],
      ["Date", formatDateLong(input.startsAt, input.timezone)],
      ["Time", `${formatTime(input.startsAt, input.timezone)} (${input.timezone.replace("_", " ")})`],
      ["Order number", input.orderNumber],
      ...(input.meetingUrl ? ([["Joining link", input.meetingUrl]] as Array<[string, string]>) : []),
    ],
    button: { label: "Open your portal", href: `${site()}/sign-in` },
    footerNote: "Need a different time? You can move the call yourself from the portal, right up to 12 hours beforehand.",
  });
}

export function appointmentReminderEmail(input: {
  contactName: string;
  orderNumber: string;
  appointmentType: AppointmentType;
  startsAt: Date;
  timezone: string;
  hoursUntil: number;
  meetingUrl?: string | null;
}) {
  const when = input.hoursUntil <= 2 ? "shortly" : "tomorrow";

  return build("appointment-reminder", `Reminder: your ${APPOINTMENT_LABEL[input.appointmentType].toLowerCase()} is ${when}`, {
    eyebrow: "Reminder",
    heading: `Your ${APPOINTMENT_LABEL[input.appointmentType].toLowerCase()} is ${when}.`,
    preview: `${formatDateLong(input.startsAt, input.timezone)} at ${formatTime(input.startsAt, input.timezone)}`,
    body: `
      <p style="margin:0 0 16px;">A short note so it doesn't creep up on you. ${APPOINTMENT_PURPOSE[input.appointmentType]}</p>
      <p style="margin:0;">If something's come up, moving the call takes ten seconds in your portal — no need to email.</p>
    `,
    facts: [
      ["Date", formatDateLong(input.startsAt, input.timezone)],
      ["Time", `${formatTime(input.startsAt, input.timezone)} (${input.timezone.replace("_", " ")})`],
      ["Order number", input.orderNumber],
      ...(input.meetingUrl ? ([["Joining link", input.meetingUrl]] as Array<[string, string]>) : []),
    ],
    button: { label: "View or reschedule", href: `${site()}/dashboard/appointments` },
    showPreviewPromise: input.appointmentType !== "FINAL_REVIEW",
  });
}

export function appointmentRescheduledEmail(input: {
  contactName: string;
  orderNumber: string;
  appointmentType: AppointmentType;
  previousStart: Date;
  startsAt: Date;
  timezone: string;
}) {
  return build("appointment-rescheduled", `Moved: your ${APPOINTMENT_LABEL[input.appointmentType].toLowerCase()}`, {
    eyebrow: "Rescheduled",
    heading: "That's moved for you.",
    preview: `Now ${formatDateLong(input.startsAt, input.timezone)} at ${formatTime(input.startsAt, input.timezone)}`,
    body: `
      <p style="margin:0 0 16px;">Your ${APPOINTMENT_LABEL[input.appointmentType].toLowerCase()} has been moved. The calendar invitation has been updated, so the entry in your own diary should change by itself.</p>
      <p style="margin:0;">No inconvenience at all — pick whatever suits.</p>
    `,
    facts: [
      ["Was", `${formatDateLong(input.previousStart, input.timezone)}, ${formatTime(input.previousStart, input.timezone)}`],
      ["Now", `${formatDateLong(input.startsAt, input.timezone)}, ${formatTime(input.startsAt, input.timezone)}`],
      ["Order number", input.orderNumber],
    ],
    button: { label: "View in your portal", href: `${site()}/dashboard/appointments` },
    showPreviewPromise: false,
  });
}

export function appointmentCancelledEmail(input: {
  contactName: string;
  orderNumber: string;
  appointmentType: AppointmentType;
  startsAt: Date;
  timezone: string;
}) {
  return build("appointment-cancelled", `Cancelled: your ${APPOINTMENT_LABEL[input.appointmentType].toLowerCase()}`, {
    eyebrow: "Cancelled",
    heading: "That's cancelled.",
    preview: "No further action needed.",
    body: `
      <p style="margin:0 0 16px;">We've taken your ${APPOINTMENT_LABEL[input.appointmentType].toLowerCase()} on ${formatDateLong(input.startsAt, input.timezone)} out of the diary. Nothing is owed and nothing is outstanding.</p>
      <p style="margin:0;">If the timing was the only problem, you're very welcome to book again whenever suits — your brief is saved against ${input.orderNumber}, so you won't have to fill anything in twice.</p>
    `,
    button: { label: "Book another time", href: `${site()}/book` },
    showPreviewPromise: false,
  });
}

// ─── Project ─────────────────────────────────────────────────────────────────

export function previewReadyEmail(input: {
  contactName: string;
  businessName: string;
  orderNumber: string;
  previewUrl: string;
}) {
  const firstName = input.contactName.split(" ")[0];

  return build("preview-ready", `Your website is ready to look at — ${input.orderNumber}`, {
    eyebrow: "Free preview",
    heading: `${firstName}, your website is ready to look at.`,
    preview: "The full site, free, before you decide anything.",
    body: `
      <p style="margin:0 0 16px;">We've built ${escapeHtml(input.businessName)}'s website and it's live on a private link for you. Not a mockup, not a flat image — the real thing, working, on your phone and your desktop.</p>
      <p style="margin:0 0 16px;">Have a proper look before our walkthrough. Click everything. Show it to someone whose opinion you trust. Write down what you'd change.</p>
      <p style="margin:0;">To be completely clear: <strong style="color:#17150F;">this costs you nothing</strong>, and you are under no obligation. If it isn't right, we'll change it. If it isn't for you, you walk away owing nothing at all.</p>
    `,
    facts: [
      ["Preview", input.previewUrl],
      ["Order number", input.orderNumber],
      ["Cost so far", "£0.00"],
    ],
    button: { label: "View your website", href: input.previewUrl },
  });
}

export function projectUpdateEmail(input: {
  contactName: string;
  orderNumber: string;
  stage: string;
  message: string;
}) {
  return build("project-update", `Progress on ${input.orderNumber}`, {
    eyebrow: "Project update",
    heading: humanise(input.stage),
    preview: input.message.slice(0, 120),
    body: `<p style="margin:0;">${escapeHtml(input.message).replace(/\n/g, "<br>")}</p>`,
    facts: [
      ["Stage", humanise(input.stage)],
      ["Order number", input.orderNumber],
    ],
    button: { label: "Follow progress", href: `${site()}/dashboard` },
  });
}

// ─── Hosting ─────────────────────────────────────────────────────────────────

export function hostingActivatedEmail(input: {
  contactName: string;
  businessName: string;
  orderNumber: string;
  plan: HostingPlan;
  domain?: string | null;
  renewsAt: Date;
  annualPence: number;
}) {
  const plan = HOSTING_PLAN_BY_KEY[input.plan];

  return build("hosting-activated", `${escapeHtml(input.businessName)} is live and hosted with us`, {
    eyebrow: "Hosting active",
    heading: "You're live, and we're looking after it.",
    preview: `${plan.name} hosting is active. Renews ${formatDateLong(input.renewsAt)}.`,
    body: `
      <p style="margin:0 0 16px;">Your website is now running on our ${plan.name.toLowerCase()} hosting. Backups are running, the certificate is issued, and we're monitoring uptime — you don't need to do anything.</p>
      <p style="margin:0 0 16px;">Small changes are included at no cost, for as long as you host with us: text edits, image swaps, opening hours, a price that's changed, a bug you've spotted. Just message us from the portal. We don't count them.</p>
      <p style="margin:0;">Hosting is billed once a year by invoice, sent separately. It renews automatically unless you tell us to stop — and you can stop any time, with your site handed over cleanly.</p>
    `,
    facts: [
      ["Plan", `${plan.name} — ${formatMoney(input.annualPence)}/year`],
      ...(input.domain ? ([["Domain", input.domain]] as Array<[string, string]>) : []),
      ["Renews", formatDateLong(input.renewsAt)],
      ["Order number", input.orderNumber],
    ],
    button: { label: "View hosting status", href: `${site()}/dashboard/hosting` },
    showPreviewPromise: false,
    footerNote: "Your domain stays registered in your name. We only connect it — you own it outright.",
  });
}

export function annualInvoiceNoticeEmail(input: {
  contactName: string;
  businessName: string;
  orderNumber: string;
  year: number;
  renewsAt: Date;
  amountPence: number;
  invoiceUrl?: string | null;
  invoiceReference: string;
}) {
  return build("annual-invoice-notice", `Your ${input.year + 1} hosting renewal — ${escapeHtml(input.businessName)}`, {
    eyebrow: "Annual renewal",
    heading: "Your hosting is due for renewal.",
    preview: `${formatMoney(input.amountPence)} for the year from ${formatDateLong(input.renewsAt)}.`,
    body: `
      <p style="margin:0 0 16px;">Another year looking after ${escapeHtml(input.businessName)}. Here's what's coming up, well ahead of time so there are no surprises.</p>
      <p style="margin:0 0 16px;">The invoice is sent separately${input.invoiceUrl ? " and can be paid from the link below" : ""} — as always, payment happens on the invoice, never on our website.</p>
      <p style="margin:0;">If you'd rather not renew, reply to this email and we'll hand everything over cleanly: your files, your content, and your domain, which was always yours.</p>
    `,
    facts: [
      ["Reference", input.invoiceReference],
      ["Amount", formatMoney(input.amountPence)],
      ["Covers", `${formatDateLong(input.renewsAt)} — ${formatDateLong(new Date(input.renewsAt.getFullYear() + 1, input.renewsAt.getMonth(), input.renewsAt.getDate()))}`],
      ["Order number", input.orderNumber],
    ],
    ...(input.invoiceUrl ? { button: { label: "View invoice", href: input.invoiceUrl } } : {}),
    showPreviewPromise: false,
  });
}

export function maintenanceUpdateEmail(input: {
  contactName: string;
  orderNumber: string;
  title: string;
  status: string;
  billable: boolean;
  quotedPence?: number | null;
}) {
  return build("maintenance-update", `Update on your change request — ${input.title}`, {
    eyebrow: "Maintenance",
    heading: input.title,
    preview: `Status: ${humanise(input.status)}`,
    body: input.billable
      ? `
      <p style="margin:0 0 16px;">This one's beyond the minor changes included with your hosting, so it's quoted work. Here's where it stands.</p>
      <p style="margin:0;">Nothing proceeds until you approve the quote, and the invoice comes separately once the work is done.</p>
    `
      : `
      <p style="margin:0 0 16px;">This is covered by the free minor changes included with your hosting — there's nothing to pay and nothing to approve.</p>
      <p style="margin:0;">We'll let you know as soon as it's live.</p>
    `,
    facts: [
      ["Status", humanise(input.status)],
      ["Billable", input.billable ? "Yes — quoted separately" : "No — included with hosting"],
      ...(input.billable && input.quotedPence
        ? ([["Quoted", formatMoney(input.quotedPence)]] as Array<[string, string]>)
        : []),
      ["Order number", input.orderNumber],
    ],
    button: { label: "View request", href: `${site()}/dashboard/maintenance` },
    showPreviewPromise: false,
  });
}

// ─── Access ──────────────────────────────────────────────────────────────────

export function signInCodeEmail(input: { name: string; code: string; orderNumber?: string | null }) {
  return build("sign-in-code", `${input.code} is your Halden sign-in code`, {
    eyebrow: "Sign in",
    heading: input.code,
    preview: `Your code is ${input.code}. It expires in 15 minutes.`,
    body: `
      <p style="margin:0 0 16px;">Enter this code to open your project portal. It works once and expires in fifteen minutes.</p>
      <p style="margin:0;">If you didn't ask to sign in, you can ignore this — nobody can get in without the code, and we'll never ask you for it.</p>
    `,
    showPreviewPromise: false,
  });
}

export function adminNewBookingEmail(input: {
  orderNumber: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  budgetLabel: string;
  businessType: string;
  startsAt: Date;
  timezone: string;
  summary: string;
}) {
  return build("admin-new-booking", `New enquiry — ${input.businessName} (${input.orderNumber})`, {
    eyebrow: "New enquiry",
    heading: input.businessName,
    preview: `${input.budgetLabel} · ${formatDateLong(input.startsAt)}`,
    body: `<p style="margin:0;">${escapeHtml(input.summary)}</p>`,
    facts: [
      ["Order", input.orderNumber],
      ["Contact", `${input.contactName} · ${input.email} · ${input.phone}`],
      ["Sector", input.businessType],
      ["Budget", input.budgetLabel],
      ["Discovery", `${formatDateLong(input.startsAt, input.timezone)}, ${formatTime(input.startsAt, input.timezone)}`],
    ],
    button: { label: "Open in admin", href: `${site()}/admin/clients` },
    showPreviewPromise: false,
  });
}

/** Emails interpolate client-supplied strings — escape everything untrusted. */
export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
