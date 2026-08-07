import "server-only";

import { db } from "@/lib/db";
import type { ProjectStage } from "@prisma/client";

/**
 * Portal data.
 *
 * Every function here takes the clientId from the *session*, never from a URL
 * parameter. There is no route in the portal that accepts an arbitrary client
 * id, which removes an entire category of authorisation bug rather than
 * defending against it in each handler.
 */

export const STAGE_ORDER: ProjectStage[] = [
  "BRIEF",
  "DISCOVERY",
  "DESIGN",
  "BUILD",
  "PREVIEW",
  "REVISIONS",
  "FINAL_REVIEW",
  "INVOICING",
  "HANDOVER",
  "LIVE",
];

export const STAGE_LABEL: Record<ProjectStage, string> = {
  BRIEF: "Brief received",
  DISCOVERY: "Discovery",
  DESIGN: "Design",
  BUILD: "Build",
  PREVIEW: "Your preview",
  REVISIONS: "Revisions",
  FINAL_REVIEW: "Final review",
  INVOICING: "Invoicing",
  HANDOVER: "Handover",
  LIVE: "Live",
};

/** Where the money stands at each stage — repeated everywhere, deliberately. */
export const STAGE_COMMERCIAL: Record<ProjectStage, string> = {
  BRIEF: "Nothing to pay",
  DISCOVERY: "Nothing to pay",
  DESIGN: "Nothing to pay",
  BUILD: "Nothing to pay",
  PREVIEW: "Nothing to pay — this is free",
  REVISIONS: "Nothing to pay",
  FINAL_REVIEW: "Price agreed on this call",
  INVOICING: "Invoice sent separately by email",
  HANDOVER: "Settled",
  LIVE: "Hosting billed annually, if chosen",
};

export function stageProgress(stage: ProjectStage) {
  return ((STAGE_ORDER.indexOf(stage) + 1) / STAGE_ORDER.length) * 100;
}

export async function getPortalOverview(clientId: string) {
  const [client, appointments, unreadMessages, files] = await Promise.all([
    db.client.findUnique({
      where: { id: clientId },
      include: {
        projects: {
          orderBy: { createdAt: "desc" },
          include: { addOns: true, hosting: { include: { domains: true } } },
        },
        hosting: { include: { domains: true } },
        invoices: { orderBy: { issuedAt: "desc" } },
        changeRequests: { orderBy: { requestedAt: "desc" }, take: 6 },
      },
    }),
    db.appointment.findMany({
      where: { clientId },
      orderBy: { startsAt: "asc" },
      include: { project: { select: { reference: true } } },
    }),
    db.message.count({ where: { clientId, authorRole: "ADMIN", readAt: null } }),
    db.fileAsset.findMany({ where: { clientId }, orderBy: { createdAt: "desc" } }),
  ]);

  if (!client) return null;

  const now = new Date();
  const upcoming = appointments.filter(
    (appointment) =>
      appointment.startsAt > now && ["SCHEDULED", "RESCHEDULED"].includes(appointment.status),
  );
  const past = appointments
    .filter((appointment) => appointment.startsAt <= now || appointment.status === "COMPLETED")
    .reverse();

  return {
    client,
    project: client.projects[0] ?? null,
    appointments: { upcoming, past, all: appointments },
    unreadMessages,
    files,
    hosting: client.hosting[0] ?? null,
    invoices: client.invoices,
    changeRequests: client.changeRequests,
  };
}

export async function getPortalMessages(clientId: string) {
  const messages = await db.message.findMany({
    where: { clientId },
    orderBy: { createdAt: "asc" },
  });

  // Opening the thread is the read receipt.
  await db.message.updateMany({
    where: { clientId, authorRole: "ADMIN", readAt: null },
    data: { readAt: new Date() },
  });

  return messages;
}

export async function getPortalFiles(clientId: string) {
  return db.fileAsset.findMany({ where: { clientId }, orderBy: { createdAt: "desc" } });
}

export async function getPortalAppointments(clientId: string) {
  return db.appointment.findMany({
    where: { clientId },
    orderBy: { startsAt: "desc" },
    include: { project: { select: { reference: true, title: true } } },
  });
}

export async function getPortalHosting(clientId: string) {
  return db.hostingAccount.findMany({
    where: { clientId },
    include: { domains: true, invoices: { orderBy: { issuedAt: "desc" } } },
  });
}

export async function getPortalChangeRequests(clientId: string) {
  return db.changeRequest.findMany({
    where: { clientId },
    orderBy: { requestedAt: "desc" },
    include: { changeType: true, invoice: true },
  });
}

export async function getPortalInvoices(clientId: string) {
  return db.invoice.findMany({
    where: { clientId, status: { not: "DRAFT" } },
    orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    include: { project: { select: { reference: true } } },
  });
}
