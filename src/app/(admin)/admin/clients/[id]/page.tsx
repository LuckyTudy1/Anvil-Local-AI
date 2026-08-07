import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminHeader } from "@/components/admin/shell";
import { ClientDetail } from "@/components/admin/client-detail";
import { Badge } from "@/components/ui/primitives";
import { BUDGET_BAND_LABEL } from "@/lib/pricing";
import { humanise } from "@/lib/utils";
import { getAdminClient } from "@/server/admin-queries";

export default async function AdminClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await getAdminClient(id);
  if (!client) notFound();

  return (
    <>
      <AdminHeader
        title={client.businessName}
        meta={
          <div className="flex flex-wrap items-center gap-3">
            <span className="tnum text-[0.8125rem] text-faint">{client.orderNumber}</span>
            <Badge>{humanise(client.status)}</Badge>
            <span className="text-[0.8125rem] text-soft">{client.businessType}</span>
            <span className="text-[0.8125rem] text-soft">{BUDGET_BAND_LABEL[client.budgetBand]}</span>
            <Link href="/admin/clients" className="link-wipe text-[0.8125rem] text-oxide">
              All clients
            </Link>
          </div>
        }
      />

      <ClientDetail
        client={{
          id: client.id,
          orderNumber: client.orderNumber,
          businessName: client.businessName,
          contactName: client.contactName,
          email: client.email,
          phone: client.phone,
          website: client.website,
          businessType: client.businessType,
          status: client.status,
          budgetLabel: BUDGET_BAND_LABEL[client.budgetBand],
          contactPreference: client.contactPreference,
          timezone: client.timezone,
          internalNotes: client.internalNotes,
          createdAt: client.createdAt.toISOString(),
          brief: client.brief
            ? {
                whatBusinessDoes: client.brief.whatBusinessDoes,
                dreamWebsite: client.brief.dreamWebsite,
                competitors: client.brief.competitors,
                inspirationUrls: client.brief.inspirationUrls,
                requiredFeatures: client.brief.requiredFeatures,
                pagesRequired: client.brief.pagesRequired,
                addOnsInterestedIn: client.brief.addOnsInterestedIn,
                hostingPreference: client.brief.hostingPreference,
                additionalNotes: client.brief.additionalNotes,
              }
            : null,
          projects: client.projects.map((project) => ({
            id: project.id,
            reference: project.reference,
            title: project.title,
            stage: project.stage,
            status: project.status,
            quotedPence: project.quotedPence,
            agreedPence: project.agreedPence,
            previewUrl: project.previewUrl,
            liveUrl: project.liveUrl,
            previewReleasedAt: project.previewReleasedAt?.toISOString() ?? null,
            launchedAt: project.launchedAt?.toISOString() ?? null,
          })),
          appointments: client.appointments.map((appointment) => ({
            id: appointment.id,
            reference: appointment.reference,
            type: appointment.type,
            status: appointment.status,
            startsAt: appointment.startsAt.toISOString(),
            timezone: appointment.timezone,
            outcomeNotes: appointment.outcomeNotes,
          })),
          invoices: client.invoices.map((invoice) => ({
            id: invoice.id,
            reference: invoice.reference,
            kind: invoice.kind,
            status: invoice.status,
            amountPence: invoice.amountPence,
            description: invoice.description,
            externalUrl: invoice.externalUrl,
            issuedAt: invoice.issuedAt?.toISOString() ?? null,
            paidAt: invoice.paidAt?.toISOString() ?? null,
          })),
          hosting: client.hosting.map((account) => ({
            id: account.id,
            reference: account.reference,
            plan: account.plan,
            status: account.status,
            serverStatus: account.serverStatus,
            annualPence: account.annualPence,
            renewsAt: account.renewsAt?.toISOString() ?? null,
            autoRenew: account.autoRenew,
            domains: account.domains.map((domain) => ({
              id: domain.id,
              name: domain.name,
              status: domain.status,
              sslStatus: domain.sslStatus,
            })),
          })),
          changeRequests: client.changeRequests.map((change) => ({
            id: change.id,
            reference: change.reference,
            title: change.title,
            status: change.status,
            tier: change.tier,
            billable: change.billable,
            quotedPence: change.quotedPence,
            requestedAt: change.requestedAt.toISOString(),
          })),
          files: client.files.map((file) => ({
            id: file.id,
            name: file.name,
            kind: file.kind,
            sizeBytes: file.sizeBytes,
            url: file.url,
            uploadedBy: file.uploadedBy,
            createdAt: file.createdAt.toISOString(),
          })),
          messages: client.messages.map((message) => ({
            id: message.id,
            authorRole: message.authorRole,
            authorName: message.authorName,
            body: message.body,
            createdAt: message.createdAt.toISOString(),
          })),
          activity: client.activity.map((entry) => ({
            id: entry.id,
            summary: entry.summary,
            createdAt: entry.createdAt.toISOString(),
          })),
        }}
      />
    </>
  );
}
