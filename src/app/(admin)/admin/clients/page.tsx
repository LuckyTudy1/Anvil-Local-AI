import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { ClientFilters } from "@/components/admin/client-filters";
import { Badge, DataTable, EmptyState, Td, Th } from "@/components/ui/primitives";
import { BUDGET_BAND_LABEL } from "@/lib/pricing";
import { formatDate, formatMoney, humanise } from "@/lib/utils";
import { getAdminClients } from "@/server/admin-queries";
import { STAGE_LABEL } from "@/server/portal-queries";
import type { ClientStatus } from "@prisma/client";

const STATUS_TONE: Record<ClientStatus, "neutral" | "moss" | "positive" | "caution" | "critical"> = {
  ENQUIRY: "caution",
  ACTIVE: "moss",
  DELIVERED: "positive",
  RETAINED: "positive",
  DORMANT: "neutral",
  LOST: "critical",
};

export default async function AdminClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; stage?: string }>;
}) {
  const params = await searchParams;
  const clients = await getAdminClients({
    query: params.q,
    status: params.status,
    stage: params.stage,
  });

  return (
    <>
      <AdminHeader
        title="Clients"
        lede="Every business we've spoken to, from first brief to hosting renewal."
        meta={<ClientFilters />}
      />

      <div className="px-6 py-8 lg:px-8">
        <p className="label pb-5">
          {clients.length} {clients.length === 1 ? "client" : "clients"}
          {params.q ? ` matching “${params.q}”` : ""}
        </p>

        {clients.length === 0 ? (
          <EmptyState
            title="Nothing matches"
            body="Try a different search — order numbers, business names, contact names, emails and phone numbers all work."
          />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Order</Th>
                <Th>Business</Th>
                <Th>Contact</Th>
                <Th>Stage</Th>
                <Th>Budget</Th>
                <Th>Hosting</Th>
                <Th>Next call</Th>
                <Th align="right">Invoiced</Th>
                <Th align="right">Status</Th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => {
                const project = client.projects[0];
                const hosting = client.hosting[0];
                const invoiced = client.invoices
                  .filter((invoice) => invoice.status === "PAID")
                  .reduce((total, invoice) => total + invoice.amountPence, 0);
                const nextCall = client.appointments[0];

                return (
                  <tr key={client.id} className="transition-colors hover:bg-raised">
                    <Td mono className="text-faint">
                      <Link href={`/admin/clients/${client.id}`} className="link-wipe">
                        {client.orderNumber}
                      </Link>
                    </Td>
                    <Td>
                      <Link href={`/admin/clients/${client.id}`} className="link-wipe text-ink">
                        {client.businessName}
                      </Link>
                      <span className="block pt-0.5 text-[0.75rem] text-faint">{client.businessType}</span>
                    </Td>
                    <Td className="text-soft">
                      {client.contactName}
                      <span className="block pt-0.5 text-[0.75rem] text-faint">{client.email}</span>
                    </Td>
                    <Td className="text-soft">{project ? STAGE_LABEL[project.stage] : "—"}</Td>
                    <Td className="text-soft">{BUDGET_BAND_LABEL[client.budgetBand]}</Td>
                    <Td>
                      {hosting ? (
                        <Badge tone={hosting.status === "ACTIVE" ? "positive" : "caution"}>
                          {humanise(hosting.plan)}
                        </Badge>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </Td>
                    <Td className="text-soft">
                      {nextCall ? formatDate(nextCall.startsAt, nextCall.timezone) : "—"}
                    </Td>
                    <Td align="right" mono>
                      {invoiced > 0 ? formatMoney(invoiced) : "—"}
                    </Td>
                    <Td align="right">
                      <Badge tone={STATUS_TONE[client.status]}>{humanise(client.status)}</Badge>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </div>
    </>
  );
}
