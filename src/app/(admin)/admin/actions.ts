"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { sendEmailInBackground } from "@/lib/email/mailer";
import {
  annualInvoiceNoticeEmail,
  hostingActivatedEmail,
  maintenanceUpdateEmail,
  previewReadyEmail,
  projectUpdateEmail,
} from "@/lib/email/templates";
import { HOSTING_PLAN_BY_KEY, suggestRenewalPence } from "@/lib/pricing";
import { generateHostingReference, generateInvoiceReference } from "@/lib/references";
import { changeTypeSchema, invoiceSchema, messageSchema } from "@/lib/validation";
import { addYears } from "@/lib/utils";
import type {
  ChangeStatus,
  ClientStatus,
  DomainStatus,
  HostingPlan,
  HostingStatus,
  InvoiceStatus,
  ProjectStage,
  ServerStatus,
  SslStatus,
} from "@prisma/client";

export type AdminResult = { ok: boolean; message?: string };

async function log(clientId: string | null, action: string, summary: string, meta?: object) {
  const session = await requireAdmin();
  await db.activityLog.create({
    data: { clientId, actorRole: "ADMIN", actorName: session.name, action, summary, meta: meta ?? undefined },
  });
}

// ─── Clients & projects ──────────────────────────────────────────────────────

export async function updateClientStatus(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const clientId = String(formData.get("clientId"));
  const status = String(formData.get("status")) as ClientStatus;

  const client = await db.client.update({ where: { id: clientId }, data: { status } });
  await log(clientId, "client.status", `Client status set to ${status.toLowerCase()}`);

  revalidatePath(`/admin/clients/${clientId}`);
  revalidatePath("/admin/clients");
  return { ok: true, message: `${client.businessName} marked ${status.toLowerCase()}.` };
}

export async function saveInternalNotes(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const clientId = String(formData.get("clientId"));
  const notes = String(formData.get("internalNotes") ?? "").slice(0, 8000);

  await db.client.update({ where: { id: clientId }, data: { internalNotes: notes || null } });
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: "Notes saved." };
}

/**
 * Moves a project along the pipeline. Reaching PREVIEW is the moment the client
 * is told their site is ready to look at — and that it costs nothing — so the
 * email is fired here rather than left to someone remembering.
 */
export async function updateProjectStage(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const projectId = String(formData.get("projectId"));
  const stage = String(formData.get("stage")) as ProjectStage;
  const previewUrl = String(formData.get("previewUrl") ?? "").trim();
  const notify = formData.get("notify") === "on";

  const project = await db.project.findUnique({
    where: { id: projectId },
    include: { client: true },
  });
  if (!project) return { ok: false, message: "Project not found." };

  const enteringPreview = stage === "PREVIEW" && project.stage !== "PREVIEW";

  const updated = await db.project.update({
    where: { id: projectId },
    data: {
      stage,
      previewUrl: previewUrl || project.previewUrl,
      previewReleasedAt: enteringPreview ? new Date() : project.previewReleasedAt,
      launchedAt: stage === "LIVE" && !project.launchedAt ? new Date() : project.launchedAt,
      status: stage === "LIVE" ? "COMPLETED" : project.status,
    },
  });

  await log(project.clientId, "project.stage", `${project.title} moved to ${stage.toLowerCase().replace("_", " ")}`);

  if (notify) {
    if (enteringPreview && updated.previewUrl) {
      sendEmailInBackground(
        project.client.email,
        previewReadyEmail({
          contactName: project.client.contactName,
          businessName: project.client.businessName,
          orderNumber: project.client.orderNumber,
          previewUrl: updated.previewUrl,
        }),
      );
    } else {
      sendEmailInBackground(
        project.client.email,
        projectUpdateEmail({
          contactName: project.client.contactName,
          orderNumber: project.client.orderNumber,
          stage,
          message: `We've moved ${project.title} to ${stage.toLowerCase().replace("_", " ")}. We'll be in touch with the detail shortly.`,
        }),
      );
    }
  }

  revalidatePath(`/admin/clients/${project.clientId}`);
  revalidatePath("/admin/pipeline");
  return { ok: true, message: `Moved to ${stage.toLowerCase().replace("_", " ")}.` };
}

export async function updateProjectPricing(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const projectId = String(formData.get("projectId"));
  const quoted = Number(formData.get("quotedPounds") ?? 0);
  const agreed = Number(formData.get("agreedPounds") ?? 0);

  if (!Number.isFinite(quoted) || !Number.isFinite(agreed) || quoted < 0 || agreed < 0) {
    return { ok: false, message: "Those figures don't look right." };
  }

  const project = await db.project.update({
    where: { id: projectId },
    data: {
      quotedPence: quoted > 0 ? Math.round(quoted * 100) : null,
      agreedPence: agreed > 0 ? Math.round(agreed * 100) : null,
      approvedAt: agreed > 0 ? new Date() : null,
    },
  });

  await log(project.clientId, "project.pricing", `Pricing set on ${project.title}`);
  revalidatePath(`/admin/clients/${project.clientId}`);
  return { ok: true, message: "Pricing saved. Raise the invoice in the accounting system." };
}

export async function sendAdminMessage(formData: FormData): Promise<AdminResult> {
  const session = await requireAdmin();
  const clientId = String(formData.get("clientId"));

  const parsed = messageSchema.safeParse({ body: formData.get("body") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  await db.message.create({
    data: { clientId, authorRole: "ADMIN", authorName: session.name, body: parsed.data.body },
  });

  revalidatePath(`/admin/clients/${clientId}`);
  revalidatePath("/admin/messages");
  return { ok: true };
}

// ─── Hosting ─────────────────────────────────────────────────────────────────

export async function createHostingAccount(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const clientId = String(formData.get("clientId"));
  const plan = String(formData.get("plan")) as HostingPlan;
  const domainName = String(formData.get("domain") ?? "").trim();

  const spec = HOSTING_PLAN_BY_KEY[plan];
  if (!spec) return { ok: false, message: "Unknown plan." };

  const client = await db.client.findUnique({
    where: { id: clientId },
    include: { projects: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!client) return { ok: false, message: "Client not found." };

  const project = client.projects[0];
  // A hosting account is bound to at most one project (schema-enforced), so an
  // existing binding must not be stolen by a second account.
  const projectTaken = project
    ? await db.hostingAccount.findUnique({ where: { projectId: project.id }, select: { id: true } })
    : null;

  const startedAt = new Date();
  const account = await db.hostingAccount.create({
    data: {
      reference: generateHostingReference(),
      plan,
      status: "ACTIVE",
      serverStatus: "PROVISIONING",
      annualPence: spec.annualPence,
      startedAt,
      renewsAt: addYears(startedAt, 1),
      autoRenew: true,
      clientId,
      projectId: projectTaken ? null : (project?.id ?? null),
    },
  });

  if (domainName) {
    await db.domain.create({
      data: {
        name: domainName.replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
        status: "AWAITING_DNS",
        sslStatus: "PENDING",
        clientId,
        hostingAccountId: account.id,
        notes: "Client owns the registration. We hold DNS only.",
      },
    });
  }

  await db.client.update({ where: { id: clientId }, data: { status: "RETAINED" } });
  await log(clientId, "hosting.created", `${spec.name} hosting activated for ${client.businessName}`);

  sendEmailInBackground(
    client.email,
    hostingActivatedEmail({
      contactName: client.contactName,
      businessName: client.businessName,
      orderNumber: client.orderNumber,
      plan,
      domain: domainName || null,
      renewsAt: addYears(startedAt, 1),
      annualPence: spec.annualPence,
    }),
  );

  revalidatePath(`/admin/clients/${clientId}`);
  revalidatePath("/admin/hosting");
  return { ok: true, message: `${spec.name} hosting activated. Activation email sent.` };
}

export async function updateHostingAccount(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const id = String(formData.get("hostingId"));
  const status = formData.get("status") as HostingStatus | null;
  const serverStatus = formData.get("serverStatus") as ServerStatus | null;
  const autoRenew = formData.get("autoRenew");
  const reason = String(formData.get("cancellationReason") ?? "").trim();

  const account = await db.hostingAccount.findUnique({ where: { id }, include: { client: true } });
  if (!account) return { ok: false, message: "Hosting account not found." };

  const cancelling = status === "CANCELLED" && account.status !== "CANCELLED";

  await db.hostingAccount.update({
    where: { id },
    data: {
      ...(status ? { status } : {}),
      ...(serverStatus ? { serverStatus, lastCheckedAt: new Date() } : {}),
      ...(autoRenew !== null ? { autoRenew: autoRenew === "on" } : {}),
      ...(cancelling ? { cancelledAt: new Date(), cancellationReason: reason || null } : {}),
    },
  });

  await log(
    account.clientId,
    "hosting.updated",
    cancelling
      ? `Hosting cancelled for ${account.client.businessName}${reason ? ` — ${reason}` : ""}`
      : `Hosting updated for ${account.client.businessName}`,
  );

  revalidatePath("/admin/hosting");
  revalidatePath(`/admin/clients/${account.clientId}`);
  return { ok: true, message: cancelling ? "Hosting cancelled." : "Hosting updated." };
}

export async function updateDomain(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const id = String(formData.get("domainId"));
  const status = formData.get("status") as DomainStatus | null;
  const sslStatus = formData.get("sslStatus") as SslStatus | null;
  const registrar = String(formData.get("registrar") ?? "").trim();

  const domain = await db.domain.update({
    where: { id },
    data: {
      ...(status ? { status, connectedAt: status === "CONNECTED" ? new Date() : null } : {}),
      ...(sslStatus ? { sslStatus } : {}),
      ...(registrar ? { registrar } : {}),
    },
  });

  await log(domain.clientId, "domain.updated", `Domain ${domain.name} updated`);
  revalidatePath("/admin/domains");
  return { ok: true, message: "Domain updated." };
}

// ─── Change control ──────────────────────────────────────────────────────────

export async function saveChangeType(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");

  const parsed = changeTypeSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description"),
    category: formData.get("category"),
    pricePence: Math.round(Number(formData.get("pricePounds") ?? 0) * 100),
    estimatedHours: formData.get("estimatedHours"),
    active: formData.get("active") === "on",
  });

  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  const data = {
    name: parsed.data.name,
    description: parsed.data.description || null,
    category: parsed.data.category,
    pricePence: parsed.data.pricePence,
    estimatedHours: parsed.data.estimatedHours,
    active: parsed.data.active,
    tier: "MAJOR_BILLABLE" as const,
  };

  try {
    if (id) {
      await db.changeType.update({ where: { id }, data });
    } else {
      await db.changeType.create({ data });
    }
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { ok: false, message: "There's already a change type with that name." };
    }
    throw error;
  }

  await log(null, "changetype.saved", `Change catalogue updated: ${parsed.data.name}`);
  revalidatePath("/admin/change-types");
  return { ok: true, message: id ? "Change type updated." : "Change type added." };
}

export async function deleteChangeType(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const id = String(formData.get("id"));

  // Deleting would orphan the history of work already done against it, so a
  // retired type is deactivated instead — it stops appearing in pickers but
  // every past request keeps its provenance.
  const type = await db.changeType.update({ where: { id }, data: { active: false } });
  await log(null, "changetype.retired", `Retired change type: ${type.name}`);

  revalidatePath("/admin/change-types");
  return { ok: true, message: `${type.name} retired. Past work keeps its history.` };
}

/**
 * Triage. This is where the studio decides whether a client's request falls
 * inside the free minor-changes allowance or needs quoting — the single most
 * commercially sensitive judgement in the whole maintenance model.
 */
export async function triageChangeRequest(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const id = String(formData.get("changeId"));
  const status = formData.get("status") as ChangeStatus | null;
  const billable = formData.get("billable") === "on";
  const changeTypeId = String(formData.get("changeTypeId") ?? "");
  const quotedPounds = Number(formData.get("quotedPounds") ?? 0);
  const hoursSpent = Number(formData.get("hoursSpent") ?? 0);
  const notify = formData.get("notify") === "on";

  const change = await db.changeRequest.findUnique({
    where: { id },
    include: { client: true },
  });
  if (!change) return { ok: false, message: "Change request not found." };

  const quotedPence = billable && quotedPounds > 0 ? Math.round(quotedPounds * 100) : null;

  const updated = await db.changeRequest.update({
    where: { id },
    data: {
      ...(status ? { status } : {}),
      tier: billable ? "MAJOR_BILLABLE" : "MINOR_INCLUDED",
      billable,
      quotedPence,
      hoursSpent: hoursSpent > 0 ? hoursSpent : change.hoursSpent,
      changeTypeId: changeTypeId || null,
      completedAt: status === "COMPLETED" ? new Date() : change.completedAt,
    },
  });

  await log(
    change.clientId,
    "change.triaged",
    `${change.title} — ${billable ? "billable" : "included free"}, ${(status ?? change.status).toLowerCase()}`,
  );

  if (notify) {
    sendEmailInBackground(
      change.client.email,
      maintenanceUpdateEmail({
        contactName: change.client.contactName,
        orderNumber: change.client.orderNumber,
        title: change.title,
        status: updated.status,
        billable,
        quotedPence,
      }),
    );
  }

  revalidatePath("/admin/maintenance");
  revalidatePath(`/admin/clients/${change.clientId}`);
  return { ok: true, message: billable ? "Marked billable and quoted." : "Marked as an included change." };
}

// ─── Invoices (records of externally-raised documents) ───────────────────────

export async function recordInvoice(formData: FormData): Promise<AdminResult> {
  await requireAdmin();

  const parsed = invoiceSchema.safeParse({
    clientId: formData.get("clientId"),
    kind: formData.get("kind"),
    description: formData.get("description"),
    amountPence: Math.round(Number(formData.get("amountPounds") ?? 0) * 100),
    status: formData.get("status") || "DRAFT",
    externalUrl: formData.get("externalUrl") || "",
    externalRef: formData.get("externalRef") || "",
    dueAt: formData.get("dueAt") || "",
    notes: formData.get("notes") || "",
  });

  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  const now = new Date();
  const invoice = await db.invoice.create({
    data: {
      reference: generateInvoiceReference(now.getUTCFullYear()),
      kind: parsed.data.kind,
      status: parsed.data.status,
      amountPence: parsed.data.amountPence,
      description: parsed.data.description,
      externalUrl: parsed.data.externalUrl || null,
      externalRef: parsed.data.externalRef || null,
      issuedAt: parsed.data.status === "DRAFT" ? null : now,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
      periodYear: now.getUTCFullYear(),
      notes: parsed.data.notes || null,
      clientId: parsed.data.clientId,
    },
  });

  await log(
    parsed.data.clientId,
    "invoice.recorded",
    `Recorded invoice ${invoice.reference} — ${parsed.data.description}`,
  );

  revalidatePath("/admin/invoices");
  revalidatePath(`/admin/clients/${parsed.data.clientId}`);
  return {
    ok: true,
    message: "Recorded. Remember this is a record only — raise the actual invoice in the accounting system.",
  };
}

export async function updateInvoiceStatus(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const id = String(formData.get("invoiceId"));
  const status = String(formData.get("status")) as InvoiceStatus;

  const invoice = await db.invoice.update({
    where: { id },
    data: {
      status,
      paidAt: status === "PAID" ? new Date() : null,
      issuedAt: status !== "DRAFT" ? new Date() : null,
    },
  });

  await log(invoice.clientId, "invoice.status", `${invoice.reference} marked ${status.toLowerCase()}`);
  revalidatePath("/admin/invoices");
  revalidatePath(`/admin/clients/${invoice.clientId}`);
  return { ok: true, message: `${invoice.reference} marked ${status.toLowerCase()}.` };
}

// ─── Year end ────────────────────────────────────────────────────────────────

/**
 * Snapshots the ledger for a year. The live figures keep moving as invoices are
 * settled; a saved report freezes what was true when the renewal conversation
 * happened, which is the version that has to be defensible later.
 */
export async function generateAnnualReports(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const year = Number(formData.get("year"));
  if (!Number.isInteger(year)) return { ok: false, message: "Pick a year." };

  const { buildAnnualLedger } = await import("@/server/admin-queries");
  const ledger = await buildAnnualLedger(year);

  for (const row of ledger.rows) {
    await db.annualReport.upsert({
      where: { clientId_year: { clientId: row.client.id, year } },
      create: {
        clientId: row.client.id,
        year,
        hostingPence: row.hostingPence,
        maintenancePence: row.maintenancePence,
        changesPence: row.changesPence,
        projectPence: row.projectPence,
        totalPence: row.totalPence,
        outstandingPence: row.outstandingPence,
        suggestedRenewalPence: row.suggestedRenewalPence,
        minorChangesCount: row.minorChanges,
        majorChangesCount: row.majorChanges,
      },
      update: {
        hostingPence: row.hostingPence,
        maintenancePence: row.maintenancePence,
        changesPence: row.changesPence,
        projectPence: row.projectPence,
        totalPence: row.totalPence,
        outstandingPence: row.outstandingPence,
        suggestedRenewalPence: row.suggestedRenewalPence,
        minorChangesCount: row.minorChanges,
        majorChangesCount: row.majorChanges,
        generatedAt: new Date(),
      },
    });
  }

  await log(null, "annual.generated", `Generated ${ledger.rows.length} annual reports for ${year}`);
  revalidatePath("/admin/annual");
  return { ok: true, message: `Snapshotted ${ledger.rows.length} client reports for ${year}.` };
}

/** Emails the renewal notice. The invoice itself is still raised externally. */
export async function sendRenewalNotice(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const hostingId = String(formData.get("hostingId"));
  const amountPounds = Number(formData.get("amountPounds") ?? 0);

  const account = await db.hostingAccount.findUnique({
    where: { id: hostingId },
    include: { client: true },
  });
  if (!account || !account.renewsAt) return { ok: false, message: "Hosting account not found." };

  const amountPence =
    amountPounds > 0
      ? Math.round(amountPounds * 100)
      : suggestRenewalPence(account.annualPence, 0);

  const year = new Date().getUTCFullYear();
  const invoice = await db.invoice.create({
    data: {
      reference: generateInvoiceReference(year),
      kind: "HOSTING",
      status: "DRAFT",
      amountPence,
      description: `${account.plan.charAt(0)}${account.plan.slice(1).toLowerCase()} hosting — annual renewal`,
      dueAt: account.renewsAt,
      periodYear: year,
      clientId: account.clientId,
      hostingAccountId: account.id,
      notes: "Record only. Raise the payable invoice in the accounting system.",
    },
  });

  sendEmailInBackground(
    account.client.email,
    annualInvoiceNoticeEmail({
      contactName: account.client.contactName,
      businessName: account.client.businessName,
      orderNumber: account.client.orderNumber,
      year,
      renewsAt: account.renewsAt,
      amountPence,
      invoiceUrl: null,
      invoiceReference: invoice.reference,
    }),
  );

  await log(account.clientId, "hosting.renewal-notice", `Renewal notice sent to ${account.client.businessName}`);
  revalidatePath("/admin/annual");
  revalidatePath("/admin/hosting");
  return { ok: true, message: "Notice emailed and a draft record created. Raise the real invoice externally." };
}

/** CSV of the year's ledger, for import into the accounting system. */
export async function exportAnnualCsv(year: number): Promise<string> {
  await requireAdmin();
  const { buildAnnualLedger } = await import("@/server/admin-queries");
  const ledger = await buildAnnualLedger(year);

  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const pounds = (pence: number) => (pence / 100).toFixed(2);

  const rows = [
    [
      "Order number", "Business", "Contact", "Email", "Hosting", "Maintenance",
      "Change requests", "Projects", "Total", "Outstanding", "Minor changes",
      "Major changes", "Current annual", "Suggested renewal",
    ].join(","),
    ...ledger.rows.map((row) =>
      [
        escape(row.client.orderNumber),
        escape(row.client.businessName),
        escape(row.client.contactName),
        escape(row.client.email),
        pounds(row.hostingPence),
        pounds(row.maintenancePence),
        pounds(row.changesPence),
        pounds(row.projectPence),
        pounds(row.totalPence),
        pounds(row.outstandingPence),
        row.minorChanges,
        row.majorChanges,
        pounds(row.currentAnnualPence),
        pounds(row.suggestedRenewalPence),
      ].join(","),
    ),
    [
      escape("TOTAL"), "", "", "",
      pounds(ledger.totals.hostingPence),
      pounds(ledger.totals.maintenancePence),
      pounds(ledger.totals.changesPence),
      pounds(ledger.totals.projectPence),
      pounds(ledger.totals.totalPence),
      pounds(ledger.totals.outstandingPence),
      "", "", "",
      pounds(ledger.totals.suggestedRenewalPence),
    ].join(","),
  ];

  return rows.join("\n");
}

// ─── Availability ────────────────────────────────────────────────────────────

export async function saveAvailabilityBlock(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const from = String(formData.get("startsAt"));
  const to = String(formData.get("endsAt"));
  const reason = String(formData.get("reason") ?? "").trim();

  const startsAt = new Date(from);
  const endsAt = new Date(to);

  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return { ok: false, message: "Those dates don't look right." };
  }
  if (endsAt <= startsAt) return { ok: false, message: "The end has to be after the start." };

  await db.availabilityBlock.create({ data: { startsAt, endsAt, reason: reason || null } });
  await log(null, "availability.blocked", `Blocked ${from} to ${to}${reason ? ` — ${reason}` : ""}`);

  revalidatePath("/admin/availability");
  revalidatePath("/book");
  return { ok: true, message: "Diary blocked. Those slots are now closed to booking." };
}

export async function deleteAvailabilityBlock(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  await db.availabilityBlock.delete({ where: { id: String(formData.get("id")) } });
  revalidatePath("/admin/availability");
  revalidatePath("/book");
  return { ok: true, message: "Block removed. Those slots are bookable again." };
}

export async function saveAvailabilityRule(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const dayOfWeek = Number(formData.get("dayOfWeek"));
  const startMinute = Number(formData.get("startHour")) * 60;
  const endMinute = Number(formData.get("endHour")) * 60;

  if (endMinute <= startMinute) return { ok: false, message: "The end has to be after the start." };

  await db.availabilityRule.deleteMany({ where: { dayOfWeek } });
  await db.availabilityRule.create({ data: { dayOfWeek, startMinute, endMinute, active: true } });

  await log(null, "availability.rule", `Published hours changed for day ${dayOfWeek}`);
  revalidatePath("/admin/availability");
  revalidatePath("/book");
  return { ok: true, message: "Hours updated." };
}

export async function clearAvailabilityRule(formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const dayOfWeek = Number(formData.get("dayOfWeek"));
  await db.availabilityRule.deleteMany({ where: { dayOfWeek } });
  await log(null, "availability.rule", `Closed day ${dayOfWeek} to bookings`);
  revalidatePath("/admin/availability");
  revalidatePath("/book");
  return { ok: true, message: "That day is now closed." };
}
