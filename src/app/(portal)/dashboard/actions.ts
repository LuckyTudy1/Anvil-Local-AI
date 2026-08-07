"use server";

import { revalidatePath } from "next/cache";

import { APPOINTMENT_DURATIONS, validateSlot } from "@/lib/availability";
import { requireClient } from "@/lib/auth";
import { db } from "@/lib/db";
import { sendEmailInBackground, studioEmailAddress } from "@/lib/email/mailer";
import {
  appointmentCancelledEmail,
  appointmentRescheduledEmail,
} from "@/lib/email/templates";
import { cancelCalendarEvent, updateCalendarEvent } from "@/lib/google/calendar";
import { storeClientFile, validateUpload } from "@/lib/google/drive";
import { generateChangeReference } from "@/lib/references";
import { cancelSchema, changeRequestSchema, messageSchema, rescheduleSchema } from "@/lib/validation";
import { loadAvailabilityWindows, loadBlocks, loadBusyIntervals } from "@/server/booking-queries";

export type ActionResult = { ok: boolean; message?: string };

/**
 * Portal actions.
 *
 * Every one of these re-derives the client id from the session and scopes its
 * `where` clause by it. Passing an appointment id that belongs to someone else
 * doesn't produce an authorisation error — it produces "not found", because the
 * row is genuinely not in this client's world.
 */

export async function rescheduleAppointment(formData: FormData): Promise<ActionResult> {
  const session = await requireClient();

  const parsed = rescheduleSchema.safeParse({
    appointmentId: formData.get("appointmentId"),
    slotStart: formData.get("slotStart"),
    timezone: formData.get("timezone"),
  });
  if (!parsed.success) return { ok: false, message: "Please choose a valid time." };

  const appointment = await db.appointment.findFirst({
    where: { id: parsed.data.appointmentId, clientId: session.clientId },
    include: { client: { include: { brief: true } }, project: true },
  });
  if (!appointment) return { ok: false, message: "We couldn't find that appointment." };

  if (appointment.status === "CANCELLED" || appointment.status === "COMPLETED") {
    return { ok: false, message: "That appointment can't be moved any more." };
  }

  const start = new Date(parsed.data.slotStart);
  const duration = APPOINTMENT_DURATIONS[appointment.type];
  const end = new Date(start.getTime() + duration * 60_000);

  const window = { from: new Date(start.getTime() - 86_400_000), to: new Date(start.getTime() + 86_400_000) };
  const [windows, busy, blocks] = await Promise.all([
    loadAvailabilityWindows(),
    loadBusyIntervals(window.from, window.to),
    loadBlocks(window.from, window.to),
  ]);

  // Its own current slot must not count as a collision with itself.
  const filteredBusy = busy.filter(
    (interval) => interval.startsAt.getTime() !== appointment.startsAt.getTime(),
  );

  const check = validateSlot({ start, type: appointment.type, windows, busy: filteredBusy, blocks });
  if (!check.ok) return { ok: false, message: check.reason };

  const previousStart = appointment.startsAt;

  const updated = await db.appointment.update({
    where: { id: appointment.id },
    data: {
      startsAt: start,
      endsAt: end,
      timezone: parsed.data.timezone,
      status: "RESCHEDULED",
      rescheduledFromId: appointment.id,
    },
  });

  // Old reminders point at a time that no longer exists.
  await db.appointmentReminder.deleteMany({ where: { appointmentId: appointment.id, sentAt: null } });
  await db.appointmentReminder.createMany({
    data: [
      { appointmentId: appointment.id, sendAt: new Date(start.getTime() - 24 * 3_600_000) },
      { appointmentId: appointment.id, sendAt: new Date(start.getTime() - 2 * 3_600_000) },
    ],
  });

  void updateCalendarEvent({
    appointment: updated,
    client: appointment.client,
    project: appointment.project,
  }).catch((error) => console.error("[portal] calendar update failed:", error));

  await db.activityLog.create({
    data: {
      clientId: session.clientId,
      actorRole: "CLIENT",
      actorName: session.name,
      action: "appointment.rescheduled",
      summary: `Moved their ${appointment.type.toLowerCase().replace("_", " ")} appointment`,
      meta: { from: previousStart.toISOString(), to: start.toISOString() },
    },
  });

  sendEmailInBackground(
    appointment.client.email,
    appointmentRescheduledEmail({
      contactName: appointment.client.contactName,
      orderNumber: appointment.client.orderNumber,
      appointmentType: appointment.type,
      previousStart,
      startsAt: start,
      timezone: parsed.data.timezone,
    }),
  );

  revalidatePath("/dashboard/appointments");
  revalidatePath("/dashboard");
  return { ok: true, message: "That's moved. We've updated the calendar invitation." };
}

export async function cancelAppointment(formData: FormData): Promise<ActionResult> {
  const session = await requireClient();

  const parsed = cancelSchema.safeParse({
    appointmentId: formData.get("appointmentId"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) return { ok: false, message: "We couldn't process that." };

  const appointment = await db.appointment.findFirst({
    where: { id: parsed.data.appointmentId, clientId: session.clientId },
    include: { client: true },
  });
  if (!appointment) return { ok: false, message: "We couldn't find that appointment." };

  await db.appointment.update({
    where: { id: appointment.id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancellationReason: parsed.data.reason || null,
    },
  });

  await db.appointmentReminder.deleteMany({ where: { appointmentId: appointment.id, sentAt: null } });

  void cancelCalendarEvent(appointment.googleEventId).catch((error) =>
    console.error("[portal] calendar cancel failed:", error),
  );

  await db.activityLog.create({
    data: {
      clientId: session.clientId,
      actorRole: "CLIENT",
      actorName: session.name,
      action: "appointment.cancelled",
      summary: `Cancelled their ${appointment.type.toLowerCase().replace("_", " ")} appointment`,
      meta: { reason: parsed.data.reason ?? null },
    },
  });

  sendEmailInBackground(
    appointment.client.email,
    appointmentCancelledEmail({
      contactName: appointment.client.contactName,
      orderNumber: appointment.client.orderNumber,
      appointmentType: appointment.type,
      startsAt: appointment.startsAt,
      timezone: appointment.timezone,
    }),
  );

  revalidatePath("/dashboard/appointments");
  revalidatePath("/dashboard");
  return { ok: true, message: "Cancelled. Nothing is owed — book again whenever suits." };
}

export async function sendMessage(formData: FormData): Promise<ActionResult> {
  const session = await requireClient();

  const parsed = messageSchema.safeParse({ body: formData.get("body") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  await db.message.create({
    data: {
      clientId: session.clientId,
      authorRole: "CLIENT",
      authorName: session.name,
      body: parsed.data.body,
    },
  });

  await db.activityLog.create({
    data: {
      clientId: session.clientId,
      actorRole: "CLIENT",
      actorName: session.name,
      action: "message.sent",
      summary: "Sent a message from the portal",
    },
  });

  revalidatePath("/dashboard/messages");
  return { ok: true };
}

export async function uploadPortalFile(formData: FormData): Promise<ActionResult> {
  const session = await requireClient();

  const file = formData.get("file");
  const kind = String(formData.get("kind") ?? "OTHER");

  if (!(file instanceof File)) return { ok: false, message: "No file was attached." };

  const check = validateUpload({ size: file.size, type: file.type, name: file.name });
  if (!check.ok) return { ok: false, message: check.reason };

  const client = await db.client.findUnique({
    where: { id: session.clientId },
    select: { orderNumber: true, projects: { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } } },
  });
  if (!client) return { ok: false, message: "We couldn't find your account." };

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const stored = await storeClientFile(
      { name: file.name, mimeType: file.type, bytes },
      client.orderNumber,
    );

    await db.fileAsset.create({
      data: {
        clientId: session.clientId,
        projectId: client.projects[0]?.id ?? null,
        kind: ["LOGO", "BRAND_ASSET", "CONTENT", "INSPIRATION"].includes(kind)
          ? (kind as "LOGO" | "BRAND_ASSET" | "CONTENT" | "INSPIRATION")
          : "OTHER",
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        url: stored.url,
        driveFileId: stored.driveFileId ?? null,
        uploadedBy: "CLIENT",
      },
    });

    revalidatePath("/dashboard/files");
    return { ok: true, message: `${file.name} uploaded.` };
  } catch (error) {
    console.error("[portal] upload failed:", error);
    return { ok: false, message: "We couldn't store that file. Try again, or email it to us." };
  }
}

export async function requestChange(formData: FormData): Promise<ActionResult> {
  const session = await requireClient();

  const parsed = changeRequestSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  const client = await db.client.findUnique({
    where: { id: session.clientId },
    select: {
      orderNumber: true,
      businessName: true,
      projects: { select: { id: true }, take: 1, orderBy: { createdAt: "desc" } },
      hosting: { select: { id: true }, take: 1 },
    },
  });
  if (!client) return { ok: false, message: "We couldn't find your account." };

  // Clients never set the tier or the price — the studio triages every request
  // and decides whether it falls inside the free minor-changes allowance.
  await db.changeRequest.create({
    data: {
      reference: generateChangeReference(),
      title: parsed.data.title,
      description: parsed.data.description,
      tier: "MINOR_INCLUDED",
      status: "REQUESTED",
      billable: false,
      clientId: session.clientId,
      projectId: client.projects[0]?.id ?? null,
      periodYear: new Date().getUTCFullYear(),
    },
  });

  await db.activityLog.create({
    data: {
      clientId: session.clientId,
      actorRole: "CLIENT",
      actorName: session.name,
      action: "change.requested",
      summary: `Requested a change: ${parsed.data.title}`,
    },
  });

  sendEmailInBackground(studioEmailAddress(), {
    template: "admin-change-request",
    subject: `Change request — ${client.businessName} (${client.orderNumber})`,
    html: `<p><strong>${client.businessName}</strong> (${client.orderNumber}) requested:</p><p>${parsed.data.title}</p><p>${parsed.data.description}</p>`,
    text: `${client.businessName} (${client.orderNumber})\n\n${parsed.data.title}\n\n${parsed.data.description}`,
  });

  revalidatePath("/dashboard/maintenance");
  return {
    ok: true,
    message:
      "Sent. We'll confirm within one working day whether it's covered by your free minor changes or needs a quote.",
  };
}
