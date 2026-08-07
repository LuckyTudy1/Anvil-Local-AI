import "server-only";

import { GOOGLE_SCOPES, googleFetch, isGoogleConfigured } from "@/lib/google/auth";
import { BUDGET_BAND_LABEL } from "@/lib/pricing";
import { formatMoney, humanise } from "@/lib/utils";
import type { Appointment, Brief, Client, Project } from "@prisma/client";

/**
 * Google Calendar sync.
 *
 * Every appointment becomes a calendar event carrying the full commercial
 * context — order number, business, budget, brief — so the studio can walk into
 * a call from a phone notification without opening the admin console.
 *
 * Sync is best-effort by design: a Calendar outage must never prevent a client
 * from booking. Failures are logged and the appointment is still written.
 */

const API = "https://www.googleapis.com/calendar/v3";
const scopes = [GOOGLE_SCOPES.calendar];

type GoogleEvent = { id: string; htmlLink?: string; hangoutLink?: string };

function calendarId() {
  return encodeURIComponent(process.env.GOOGLE_CALENDAR_ID ?? "primary");
}

const APPOINTMENT_LABEL: Record<Appointment["type"], string> = {
  DISCOVERY: "Discovery call",
  PREVIEW: "Website preview",
  FINAL_REVIEW: "Final review",
};

type SyncContext = {
  appointment: Appointment;
  client: Client & { brief?: Brief | null };
  project?: Project | null;
};

/** The event body. Written as prose because it is read on a phone screen. */
function buildEvent({ appointment, client, project }: SyncContext) {
  const brief = client.brief;
  const lines = [
    `${APPOINTMENT_LABEL[appointment.type]} — ${client.businessName}`,
    "",
    `Order number   ${client.orderNumber}`,
    `Reference      ${appointment.reference}`,
    project ? `Project        ${project.reference} · ${humanise(project.stage)}` : null,
    "",
    "── Client ──",
    `Contact        ${client.contactName}`,
    `Business       ${client.businessName}`,
    `Sector         ${client.businessType}`,
    `Email          ${client.email}`,
    `Phone          ${client.phone}`,
    client.website ? `Current site   ${client.website}` : null,
    `Prefers        ${humanise(client.contactPreference)}`,
    `Their timezone ${appointment.timezone}`,
    "",
    "── Commercial ──",
    `Budget band    ${BUDGET_BAND_LABEL[client.budgetBand]}`,
    project?.quotedPence ? `Quoted         ${formatMoney(project.quotedPence)}` : null,
    project?.agreedPence ? `Agreed         ${formatMoney(project.agreedPence)}` : null,
    "",
  ];

  if (brief) {
    lines.push(
      "── Brief ──",
      "What they do:",
      brief.whatBusinessDoes,
      "",
      "The site they want:",
      brief.dreamWebsite,
      "",
    );
    if (brief.competitors) lines.push("Competitors:", brief.competitors, "");
    if (brief.requiredFeatures.length) lines.push(`Features: ${brief.requiredFeatures.join(", ")}`);
    if (brief.pagesRequired.length) lines.push(`Pages: ${brief.pagesRequired.join(", ")}`);
    if (brief.inspirationUrls.length) lines.push(`Inspiration: ${brief.inspirationUrls.join("  ")}`);
    lines.push(`Hosting: ${humanise(brief.hostingPreference)}`);
    if (brief.additionalNotes) lines.push("", "Notes:", brief.additionalNotes);
  }

  if (appointment.clientNotes) lines.push("", "── Client added ──", appointment.clientNotes);

  lines.push(
    "",
    "── Reminder ──",
    "The preview is free. No payment is taken until after the final review,",
    "and then only by invoice sent separately.",
  );

  return {
    summary: `${APPOINTMENT_LABEL[appointment.type]} · ${client.businessName} · ${client.orderNumber}`,
    description: lines.filter((line) => line !== null).join("\n"),
    start: { dateTime: appointment.startsAt.toISOString(), timeZone: "UTC" },
    end: { dateTime: appointment.endsAt.toISOString(), timeZone: "UTC" },
    attendees: [{ email: client.email, displayName: client.contactName }],
    guestsCanModify: false,
    reminders: {
      useDefault: false,
      overrides: [
        { method: "email", minutes: 24 * 60 },
        { method: "popup", minutes: 30 },
      ],
    },
    extendedProperties: {
      private: {
        haldenOrderNumber: client.orderNumber,
        haldenAppointmentId: appointment.id,
        haldenAppointmentType: appointment.type,
        haldenClientId: client.id,
      },
    },
  };
}

export async function createCalendarEvent(context: SyncContext): Promise<string | null> {
  if (!isGoogleConfigured()) {
    console.info("[calendar] not configured — skipping event creation for", context.appointment.reference);
    return null;
  }

  const event = await googleFetch<GoogleEvent>(
    `${API}/calendars/${calendarId()}/events?sendUpdates=all&conferenceDataVersion=1`,
    scopes,
    { method: "POST", body: JSON.stringify(buildEvent(context)) },
  );

  return event?.id ?? null;
}

/** Called on reschedule and on any change to the underlying brief. */
export async function updateCalendarEvent(context: SyncContext): Promise<boolean> {
  const eventId = context.appointment.googleEventId;
  if (!isGoogleConfigured() || !eventId) return false;

  const result = await googleFetch<GoogleEvent>(
    `${API}/calendars/${calendarId()}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    scopes,
    { method: "PATCH", body: JSON.stringify(buildEvent(context)) },
  );
  return Boolean(result);
}

/**
 * Cancellations keep the event and mark it cancelled rather than deleting it,
 * so the studio retains a record of what was in the diary.
 */
export async function cancelCalendarEvent(eventId: string | null): Promise<boolean> {
  if (!isGoogleConfigured() || !eventId) return false;

  const result = await googleFetch<GoogleEvent>(
    `${API}/calendars/${calendarId()}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    scopes,
    { method: "PATCH", body: JSON.stringify({ status: "cancelled" }) },
  );
  return Boolean(result);
}

/**
 * Existing commitments in the studio calendar, so the booking UI can't offer a
 * slot the studio is already busy for. Falls back to an empty list — the
 * database's own appointments remain the primary collision check.
 */
export async function fetchBusyIntervals(from: Date, to: Date) {
  if (!isGoogleConfigured()) return [];

  const result = await googleFetch<{ calendars: Record<string, { busy: Array<{ start: string; end: string }> }> }>(
    "https://www.googleapis.com/calendar/v3/freeBusy",
    scopes,
    {
      method: "POST",
      body: JSON.stringify({
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        items: [{ id: process.env.GOOGLE_CALENDAR_ID ?? "primary" }],
      }),
    },
  );

  if (!result) return [];

  return Object.values(result.calendars ?? {}).flatMap((calendar) =>
    (calendar.busy ?? []).map((slot) => ({
      startsAt: new Date(slot.start),
      endsAt: new Date(slot.end),
    })),
  );
}
