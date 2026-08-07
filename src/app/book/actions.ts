"use server";

import { headers } from "next/headers";

import {
  APPOINTMENT_DURATIONS,
  STUDIO_TIMEZONE,
  validateSlot,
} from "@/lib/availability";
import { db } from "@/lib/db";
import { sendEmailInBackground, studioEmailAddress } from "@/lib/email/mailer";
import { adminNewBookingEmail, bookingConfirmationEmail } from "@/lib/email/templates";
import { createCalendarEvent } from "@/lib/google/calendar";
import { BUDGET_BAND_LABEL } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  generateAppointmentReference,
  generateOrderNumber,
  generateProjectReference,
  uniqueReference,
} from "@/lib/references";
import { bookingSchema, fieldErrors } from "@/lib/validation";
import { loadAvailabilityWindows, loadBlocks, loadBusyIntervals } from "@/server/booking-queries";
import { truncate } from "@/lib/utils";

export type BookingResult =
  | { ok: true; orderNumber: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

/**
 * Creating a booking.
 *
 * This is the one write on the public site, so it does the paranoid version of
 * everything: rate limit, honeypot, full re-validation, and — critically — a
 * *server-side* slot check inside the same transaction that writes the
 * appointment. The client's calendar can be minutes stale or simply lying;
 * only this check decides whether a slot is really free.
 */
export async function submitBooking(input: unknown): Promise<BookingResult> {
  // ── Abuse controls ───────────────────────────────────────────────────────
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headerList.get("x-real-ip") ??
    "unknown";

  const limit = checkRateLimit(`booking:${ip}`, { max: 5, windowMs: 60 * 60 * 1000 });
  if (!limit.ok) {
    return {
      ok: false,
      message: "That's a few too many submissions. Email us directly and we'll sort it out.",
    };
  }

  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "A couple of things need another look.",
      fieldErrors: fieldErrors(parsed.error),
    };
  }

  const data = parsed.data;

  // Honeypot: silently succeed-looking failure would be kinder to a bot than
  // it deserves, but a hard error tells a scripted client exactly what tripped.
  if (data.company_website_hp) {
    return { ok: false, message: "We couldn't process that. Please email us instead." };
  }

  if (!process.env.DATABASE_URL) {
    return {
      ok: false,
      message: "Our booking system is briefly unavailable. Please email studio@halden.co.uk.",
    };
  }

  // ── Slot validation against live state ───────────────────────────────────
  const start = new Date(data.slotStart);
  const duration = APPOINTMENT_DURATIONS.DISCOVERY;
  const end = new Date(start.getTime() + duration * 60_000);

  const [windows, busy, blocks] = await Promise.all([
    loadAvailabilityWindows(),
    loadBusyIntervals(new Date(start.getTime() - 86_400_000), new Date(start.getTime() + 86_400_000)),
    loadBlocks(new Date(start.getTime() - 86_400_000), new Date(start.getTime() + 86_400_000)),
  ]);

  const slotCheck = validateSlot({ start, type: "DISCOVERY", windows, busy, blocks });
  if (!slotCheck.ok) {
    return { ok: false, message: slotCheck.reason, fieldErrors: { slotStart: slotCheck.reason } };
  }

  try {
    const orderNumber = await uniqueReference(generateOrderNumber, async (candidate) =>
      Boolean(await db.client.findUnique({ where: { orderNumber: candidate }, select: { id: true } })),
    );

    // ── The write ──────────────────────────────────────────────────────────
    const result = await db.$transaction(async (tx) => {
      // Last line of defence against two people clicking the same slot at the
      // same instant. Inside the transaction, so it cannot interleave.
      const clash = await tx.appointment.findFirst({
        where: {
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
          startsAt: { lt: end },
          endsAt: { gt: start },
        },
        select: { id: true },
      });
      if (clash) throw new SlotTakenError();

      const client = await tx.client.create({
        data: {
          orderNumber,
          contactName: data.contactName,
          businessName: data.businessName,
          email: data.email,
          phone: data.phone,
          website: data.website || null,
          businessType: data.businessType,
          timezone: data.timezone,
          budgetBand: data.budgetBand,
          contactPreference: data.contactPreference,
          status: "ENQUIRY",
          brief: {
            create: {
              whatBusinessDoes: data.whatBusinessDoes,
              dreamWebsite: data.dreamWebsite,
              competitors: data.competitors || null,
              inspirationUrls: data.inspirationUrls,
              requiredFeatures: data.requiredFeatures,
              pagesRequired: data.pagesRequired,
              addOnsInterestedIn: data.addOnsInterestedIn,
              hostingPreference: data.hostingPreference,
              additionalNotes: data.additionalNotes || null,
            },
          },
        },
        include: { brief: true },
      });

      // The portal account. Clients sign in with an emailed code, so there is
      // no password to set and nothing for them to forget.
      await tx.user.create({
        data: {
          email: data.email,
          name: data.contactName,
          role: "CLIENT",
          clientId: client.id,
        },
      });

      const project = await tx.project.create({
        data: {
          reference: generateProjectReference(orderNumber, 1),
          title: `${data.businessName} — website`,
          clientId: client.id,
          stage: "BRIEF",
          status: "ACTIVE",
        },
      });

      const appointment = await tx.appointment.create({
        data: {
          reference: generateAppointmentReference(orderNumber, "D", 1),
          type: "DISCOVERY",
          status: "SCHEDULED",
          startsAt: start,
          endsAt: end,
          timezone: data.timezone,
          clientId: client.id,
          projectId: project.id,
        },
      });

      // Reminders are rows, not timers — a cron sweep sends whatever is due,
      // so a restart can't lose them.
      await tx.appointmentReminder.createMany({
        data: [
          { appointmentId: appointment.id, sendAt: new Date(start.getTime() - 24 * 3_600_000) },
          { appointmentId: appointment.id, sendAt: new Date(start.getTime() - 2 * 3_600_000) },
        ],
      });

      if (data.uploads.length) {
        await tx.fileAsset.createMany({
          data: data.uploads.map((file) => ({
            clientId: client.id,
            projectId: project.id,
            kind: "INSPIRATION" as const,
            name: file.name,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            url: file.url,
            driveFileId: file.driveFileId ?? null,
            uploadedBy: "CLIENT" as const,
          })),
        });
      }

      await tx.activityLog.create({
        data: {
          clientId: client.id,
          actorRole: "CLIENT",
          actorName: data.contactName,
          action: "booking.created",
          summary: `${data.businessName} submitted a brief and booked a discovery call`,
          meta: { orderNumber, budget: data.budgetBand, startsAt: start.toISOString() },
        },
      });

      return { client, project, appointment };
    });

    // ── Side effects, after the transaction has committed ───────────────────
    // Calendar sync must never roll back a booking, so it runs outside and its
    // failure is logged rather than surfaced.
    void (async () => {
      try {
        const eventId = await createCalendarEvent({
          appointment: result.appointment,
          client: { ...result.client, brief: result.client.brief },
          project: result.project,
        });
        if (eventId) {
          await db.appointment.update({
            where: { id: result.appointment.id },
            data: { googleEventId: eventId },
          });
        }
      } catch (error) {
        console.error("[booking] calendar sync failed:", error);
      }
    })();

    sendEmailInBackground(
      data.email,
      bookingConfirmationEmail({
        contactName: data.contactName,
        businessName: data.businessName,
        orderNumber,
        appointmentType: "DISCOVERY",
        startsAt: start,
        timezone: data.timezone,
      }),
    );

    sendEmailInBackground(
      studioEmailAddress(),
      adminNewBookingEmail({
        orderNumber,
        businessName: data.businessName,
        contactName: data.contactName,
        email: data.email,
        phone: data.phone,
        budgetLabel: BUDGET_BAND_LABEL[data.budgetBand],
        businessType: data.businessType,
        startsAt: start,
        timezone: data.timezone,
        summary: truncate(data.whatBusinessDoes, 400),
      }),
    );

    return { ok: true, orderNumber };
  } catch (error) {
    if (error instanceof SlotTakenError) {
      const message = "Someone took that slot while you were typing. Please pick another time.";
      return { ok: false, message, fieldErrors: { slotStart: message } };
    }

    // A duplicate email means this person already has an account.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: string }).code === "P2002"
    ) {
      return {
        ok: false,
        message:
          "We already have an enquiry under that email address. Sign in to your portal to book another call, or email us and we'll help.",
        fieldErrors: { email: "This address is already on file." },
      };
    }

    console.error("[booking] submission failed:", error);
    return {
      ok: false,
      message:
        "Something went wrong at our end — nothing to do with you. Please email studio@halden.co.uk and we'll book you in by hand.",
    };
  }
}

class SlotTakenError extends Error {
  constructor() {
    super("Slot taken");
    this.name = "SlotTakenError";
  }
}

export async function studioTimezone() {
  return STUDIO_TIMEZONE;
}
