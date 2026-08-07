import "server-only";

import { db } from "@/lib/db";

/**
 * Portal data.
 *
 * Every function here takes the clientId from the *session*, never from a URL
 * parameter. There is no route in the portal that accepts an arbitrary client
 * id, which removes an entire category of authorisation bug rather than
 * defending against it in each handler.
 */

// The pipeline vocabulary lives in lib/pipeline so client components can use
// it too. Re-exported here for the many callers that already import it from
// the query layer.
export {
  STAGE_ORDER,
  STAGE_LABEL,
  STAGE_COMMERCIAL,
  stageProgress,
  isBeforeInvoicing,
} from "@/lib/pipeline";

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
