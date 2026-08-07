import "server-only";

import { db } from "@/lib/db";
import { BUDGET_BAND_MIDPOINT, suggestRenewalPence } from "@/lib/pricing";
import { endOfYearUtc, percentChange, rateOf, startOfYearUtc } from "@/lib/utils";
import type { Prisma, ProjectStage } from "@prisma/client";

/**
 * Admin analytics.
 *
 * Everything here is computed from invoice records and project history rather
 * than kept in a rollup table. At this volume — a studio doing four projects at
 * a time — the queries are trivial, and a derived number that can't drift is
 * worth more than a cached one that can.
 */

import { PIPELINE_STAGES } from "@/lib/pipeline";

export { PIPELINE_STAGES };

export async function getAdminOverview() {
  const now = new Date();
  const year = now.getUTCFullYear();
  const yearStart = startOfYearUtc(year);
  const lastYearStart = startOfYearUtc(year - 1);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 86_400_000);

  const [
    paidThisYear,
    paidLastYear,
    outstanding,
    overdue,
    upcomingAppointments,
    activeProjects,
    clientsTotal,
    enquiriesThisPeriod,
    enquiriesLastPeriod,
    wonThisPeriod,
    hostingActive,
    hostingCancelled,
    renewalsDue,
    openChanges,
    recentActivity,
    unreadMessages,
  ] = await Promise.all([
    db.invoice.aggregate({
      where: { status: "PAID", paidAt: { gte: yearStart } },
      _sum: { amountPence: true },
    }),
    db.invoice.aggregate({
      where: { status: "PAID", paidAt: { gte: lastYearStart, lt: yearStart } },
      _sum: { amountPence: true },
    }),
    db.invoice.aggregate({
      where: { status: { in: ["SENT", "OVERDUE"] } },
      _sum: { amountPence: true },
      _count: true,
    }),
    db.invoice.aggregate({ where: { status: "OVERDUE" }, _sum: { amountPence: true }, _count: true }),
    db.appointment.findMany({
      where: { status: { in: ["SCHEDULED", "RESCHEDULED"] }, startsAt: { gte: now } },
      orderBy: { startsAt: "asc" },
      take: 8,
      include: { client: { select: { businessName: true, orderNumber: true, contactName: true } } },
    }),
    db.project.findMany({
      where: { status: "ACTIVE" },
      include: { client: { select: { businessName: true, orderNumber: true, budgetBand: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    db.client.count(),
    db.client.count({ where: { createdAt: { gte: thirtyDaysAgo } } }),
    db.client.count({ where: { createdAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } } }),
    db.project.count({ where: { approvedAt: { gte: thirtyDaysAgo } } }),
    db.hostingAccount.count({ where: { status: "ACTIVE" } }),
    db.hostingAccount.count({ where: { status: "CANCELLED" } }),
    db.hostingAccount.findMany({
      where: { status: "ACTIVE", renewsAt: { lte: new Date(now.getTime() + 60 * 86_400_000) } },
      orderBy: { renewsAt: "asc" },
      include: { client: { select: { businessName: true, orderNumber: true } } },
    }),
    db.changeRequest.count({ where: { status: { in: ["REQUESTED", "QUOTED", "IN_PROGRESS", "BLOCKED"] } } }),
    db.activityLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 12,
      include: { client: { select: { businessName: true, orderNumber: true } } },
    }),
    db.message.count({ where: { authorRole: "CLIENT", readAt: null } }),
  ]);

  // Twelve-month revenue series, built in one pass over paid invoices.
  const twelveMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const paidInvoices = await db.invoice.findMany({
    where: { status: "PAID", paidAt: { gte: twelveMonthsAgo } },
    select: { paidAt: true, amountPence: true, kind: true },
  });

  const monthly = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 1));
    return {
      label: new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(date),
      key: `${date.getUTCFullYear()}-${date.getUTCMonth()}`,
      value: 0,
    };
  });

  for (const invoice of paidInvoices) {
    if (!invoice.paidAt) continue;
    const key = `${invoice.paidAt.getUTCFullYear()}-${invoice.paidAt.getUTCMonth()}`;
    const bucket = monthly.find((month) => month.key === key);
    if (bucket) bucket.value += invoice.amountPence;
  }

  const revenueByKind = paidInvoices.reduce<Record<string, number>>((acc, invoice) => {
    acc[invoice.kind] = (acc[invoice.kind] ?? 0) + invoice.amountPence;
    return acc;
  }, {});

  // Weighted pipeline: what the active book is plausibly worth. Projects with
  // an agreed price use it; the rest fall back to the budget band's midpoint.
  const pipelineValue = activeProjects.reduce(
    (total, project) =>
      total + (project.agreedPence ?? project.quotedPence ?? BUDGET_BAND_MIDPOINT[project.client.budgetBand]),
    0,
  );

  const stageCounts = PIPELINE_STAGES.map((stage) => ({
    stage,
    count: activeProjects.filter((project) => project.stage === stage).length,
  }));

  const deliveredEver = await db.project.count({ where: { approvedAt: { not: null } } });

  // These are null, not zero, until there is something to divide by. A brand
  // new studio has no conversion rate and no churn rate — reporting 0% or
  // 100% would be inventing a result out of an empty table.
  const conversionRate = rateOf(deliveredEver, clientsTotal);
  const churnRate = rateOf(hostingCancelled, hostingActive + hostingCancelled);
  const revenuePerClient = clientsTotal > 0 ? (paidThisYear._sum.amountPence ?? 0) / clientsTotal : null;

  return {
    revenue: {
      thisYear: paidThisYear._sum.amountPence ?? 0,
      lastYear: paidLastYear._sum.amountPence ?? 0,
      change: percentChange(paidThisYear._sum.amountPence ?? 0, paidLastYear._sum.amountPence ?? 0),
      monthly,
      byKind: revenueByKind,
      perClient: revenuePerClient,
    },
    outstanding: {
      total: outstanding._sum.amountPence ?? 0,
      count: outstanding._count,
      overdueTotal: overdue._sum.amountPence ?? 0,
      overdueCount: overdue._count,
    },
    pipeline: { value: pipelineValue, stageCounts, projects: activeProjects },
    appointments: upcomingAppointments,
    clients: {
      total: clientsTotal,
      newThisPeriod: enquiriesThisPeriod,
      changeVsLastPeriod: percentChange(enquiriesThisPeriod, enquiriesLastPeriod),
      wonThisPeriod,
      conversionRate,
    },
    hosting: { active: hostingActive, cancelled: hostingCancelled, churnRate, renewalsDue },
    openChanges,
    unreadMessages,
    activity: recentActivity,
  };
}

export type ClientFilter = {
  query?: string;
  status?: string;
  stage?: string;
};

export async function getAdminClients(filter: ClientFilter = {}) {
  const where: Prisma.ClientWhereInput = {};

  if (filter.query) {
    where.OR = [
      { businessName: { contains: filter.query, mode: "insensitive" } },
      { contactName: { contains: filter.query, mode: "insensitive" } },
      { email: { contains: filter.query, mode: "insensitive" } },
      { orderNumber: { contains: filter.query.toUpperCase() } },
      { phone: { contains: filter.query } },
    ];
  }

  if (filter.status && filter.status !== "all") {
    where.status = filter.status as Prisma.ClientWhereInput["status"];
  }

  if (filter.stage && filter.stage !== "all") {
    where.projects = { some: { stage: filter.stage as ProjectStage } };
  }

  return db.client.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: {
      projects: { orderBy: { createdAt: "desc" }, take: 1 },
      hosting: { select: { status: true, plan: true, renewsAt: true } },
      invoices: { select: { amountPence: true, status: true } },
      appointments: {
        where: { status: { in: ["SCHEDULED", "RESCHEDULED"] }, startsAt: { gte: new Date() } },
        orderBy: { startsAt: "asc" },
        take: 1,
      },
      _count: { select: { messages: true, changeRequests: true, files: true } },
    },
  });
}

export async function getAdminClient(id: string) {
  return db.client.findUnique({
    where: { id },
    include: {
      brief: true,
      projects: { include: { addOns: true }, orderBy: { createdAt: "desc" } },
      appointments: { orderBy: { startsAt: "desc" } },
      files: { orderBy: { createdAt: "desc" } },
      messages: { orderBy: { createdAt: "asc" } },
      invoices: { orderBy: { createdAt: "desc" } },
      hosting: { include: { domains: true, invoices: true } },
      domains: true,
      changeRequests: { include: { changeType: true, invoice: true }, orderBy: { requestedAt: "desc" } },
      annualReports: { orderBy: { year: "desc" } },
      activity: { orderBy: { createdAt: "desc" }, take: 30 },
    },
  });
}

export async function getAdminHosting() {
  return db.hostingAccount.findMany({
    orderBy: [{ status: "asc" }, { renewsAt: "asc" }],
    include: {
      client: { select: { id: true, businessName: true, orderNumber: true, email: true } },
      domains: true,
      invoices: { where: { status: { in: ["SENT", "OVERDUE"] } } },
    },
  });
}

export async function getAdminDomains() {
  return db.domain.findMany({
    orderBy: { expiresAt: "asc" },
    include: {
      client: { select: { id: true, businessName: true, orderNumber: true } },
      hostingAccount: { select: { status: true, serverStatus: true } },
    },
  });
}

export async function getAdminChangeRequests() {
  return db.changeRequest.findMany({
    orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
    include: {
      client: { select: { id: true, businessName: true, orderNumber: true, email: true } },
      changeType: true,
      invoice: true,
    },
  });
}

export async function getChangeTypes() {
  return db.changeType.findMany({ orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }] });
}

export async function getAdminInvoices(filter: { status?: string; year?: number } = {}) {
  const where: Prisma.InvoiceWhereInput = {};
  if (filter.status && filter.status !== "all") {
    where.status = filter.status as Prisma.InvoiceWhereInput["status"];
  }
  if (filter.year) where.periodYear = filter.year;

  return db.invoice.findMany({
    where,
    orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    include: { client: { select: { id: true, businessName: true, orderNumber: true, email: true } } },
  });
}

/**
 * Year-end ledger.
 *
 * Rebuilt on demand from invoices and change requests rather than read from
 * the AnnualReport table, so the figures on screen are always current. Saving a
 * report snapshots these numbers — useful precisely because the live version
 * keeps moving.
 */
export async function buildAnnualLedger(year: number) {
  const from = startOfYearUtc(year);
  const to = endOfYearUtc(year);

  const clients = await db.client.findMany({
    where: {
      OR: [
        { invoices: { some: { periodYear: year } } },
        { hosting: { some: { status: { in: ["ACTIVE", "PAST_DUE"] } } } },
      ],
    },
    include: {
      invoices: { where: { periodYear: year } },
      hosting: true,
      changeRequests: { where: { requestedAt: { gte: from, lt: to } } },
      annualReports: { where: { year } },
    },
    orderBy: { businessName: "asc" },
  });

  const rows = clients.map((client) => {
    const paid = client.invoices.filter((invoice) => invoice.status === "PAID");
    const owing = client.invoices.filter((i) => i.status === "SENT" || i.status === "OVERDUE");

    const sumOf = (kind: string) =>
      paid.filter((invoice) => invoice.kind === kind).reduce((total, i) => total + i.amountPence, 0);

    const hostingPence = sumOf("HOSTING");
    const changesPence = sumOf("CHANGE_REQUEST");
    const maintenancePence = sumOf("MAINTENANCE");
    const projectPence = sumOf("PROJECT") + sumOf("ADD_ON");
    const outstandingPence = owing.reduce((total, invoice) => total + invoice.amountPence, 0);

    const account = client.hosting[0];

    return {
      client,
      hostingPence,
      maintenancePence,
      changesPence,
      projectPence,
      totalPence: hostingPence + maintenancePence + changesPence + projectPence,
      outstandingPence,
      minorChanges: client.changeRequests.filter((c) => c.tier === "MINOR_INCLUDED").length,
      majorChanges: client.changeRequests.filter((c) => c.tier === "MAJOR_BILLABLE").length,
      currentAnnualPence: account?.annualPence ?? 0,
      suggestedRenewalPence: account ? suggestRenewalPence(account.annualPence, changesPence) : 0,
      saved: client.annualReports[0] ?? null,
    };
  });

  const totals = rows.reduce(
    (acc, row) => ({
      hostingPence: acc.hostingPence + row.hostingPence,
      maintenancePence: acc.maintenancePence + row.maintenancePence,
      changesPence: acc.changesPence + row.changesPence,
      projectPence: acc.projectPence + row.projectPence,
      totalPence: acc.totalPence + row.totalPence,
      outstandingPence: acc.outstandingPence + row.outstandingPence,
      suggestedRenewalPence: acc.suggestedRenewalPence + row.suggestedRenewalPence,
    }),
    {
      hostingPence: 0,
      maintenancePence: 0,
      changesPence: 0,
      projectPence: 0,
      totalPence: 0,
      outstandingPence: 0,
      suggestedRenewalPence: 0,
    },
  );

  return { year, rows, totals };
}

export async function getAvailableReportYears() {
  const results = await db.invoice.findMany({
    distinct: ["periodYear"],
    select: { periodYear: true },
    orderBy: { periodYear: "desc" },
  });
  const years = results.map((row) => row.periodYear);
  const current = new Date().getUTCFullYear();
  return years.includes(current) ? years : [current, ...years];
}

export async function getAdminMessages() {
  return db.client.findMany({
    where: { messages: { some: {} } },
    select: {
      id: true,
      businessName: true,
      orderNumber: true,
      contactName: true,
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
      _count: { select: { messages: { where: { authorRole: "CLIENT", readAt: null } } } },
    },
    orderBy: { updatedAt: "desc" },
  });
}
