import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { InvoiceStatusControl } from "@/components/admin/invoice-controls";
import { Badge, DataTable, EmptyState, Panel, Stat, Td, Th } from "@/components/ui/primitives";
import { formatDate, formatMoney, humanise } from "@/lib/utils";
import { getAdminInvoices } from "@/server/admin-queries";
import type { InvoiceStatus } from "@prisma/client";

const TONE: Record<InvoiceStatus, "positive" | "caution" | "critical" | "neutral"> = {
  PAID: "positive",
  SENT: "caution",
  OVERDUE: "critical",
  DRAFT: "neutral",
  VOID: "neutral",
};

const FILTERS = ["all", "DRAFT", "SENT", "OVERDUE", "PAID"] as const;

export default async function AdminInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const params = await searchParams;
  const status = params.status ?? "all";
  const invoices = await getAdminInvoices({ status });

  const sum = (list: typeof invoices) => list.reduce((total, invoice) => total + invoice.amountPence, 0);
  const paid = invoices.filter((invoice) => invoice.status === "PAID");
  const owing = invoices.filter((i) => i.status === "SENT" || i.status === "OVERDUE");
  const overdue = invoices.filter((invoice) => invoice.status === "OVERDUE");

  return (
    <>
      <AdminHeader
        title="Invoices"
        lede="Records of invoices raised in the accounting system. Halden takes no payments — this table is for visibility and reporting, and marking something paid here moves no money."
      />

      <div className="px-6 py-8 lg:px-8">
        <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Collected" value={formatMoney(sum(paid))} note={`${paid.length} settled`} tone="positive" />
          <Stat label="Awaiting payment" value={formatMoney(sum(owing))} note={`${owing.length} outstanding`} />
          <Stat label="Overdue" value={formatMoney(sum(overdue))} note={`${overdue.length} past due`} tone={overdue.length ? "critical" : "neutral"} />
          <Stat label="Records" value={String(invoices.length)} note={status === "all" ? "All statuses" : humanise(status)} />
        </section>

        <div className="flex flex-wrap gap-2 pb-6 pt-10">
          {FILTERS.map((option) => (
            <Link
              key={option}
              href={option === "all" ? "/admin/invoices" : `/admin/invoices?status=${option}`}
              className={`border px-3 py-1.5 font-mono text-[0.625rem] uppercase tracking-[0.12em] transition-colors ${
                status === option
                  ? "border-ink bg-ink text-paper"
                  : "border-line-strong text-faint hover:border-ink hover:text-ink"
              }`}
            >
              {option === "all" ? "All" : humanise(option)}
            </Link>
          ))}
        </div>

        {invoices.length === 0 ? (
          <EmptyState
            title="Nothing here"
            body="No invoice records match. Record one from a client's Money tab after raising it in the accounting system."
          />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Reference</Th>
                <Th>Client</Th>
                <Th>Description</Th>
                <Th>Kind</Th>
                <Th>Issued</Th>
                <Th>Due</Th>
                <Th align="right">Amount</Th>
                <Th align="right">Status</Th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.id}>
                  <Td mono className="text-faint">
                    {invoice.externalUrl ? (
                      <a href={invoice.externalUrl} target="_blank" rel="noreferrer noopener" className="link-wipe">
                        {invoice.reference}
                      </a>
                    ) : (
                      invoice.reference
                    )}
                  </Td>
                  <Td>
                    <Link href={`/admin/clients/${invoice.clientId}`} className="link-wipe text-ink">
                      {invoice.client.businessName}
                    </Link>
                  </Td>
                  <Td className="text-soft">{invoice.description}</Td>
                  <Td className="text-soft">{humanise(invoice.kind)}</Td>
                  <Td className="text-soft">{invoice.issuedAt ? formatDate(invoice.issuedAt) : "—"}</Td>
                  <Td className={invoice.status === "OVERDUE" ? "text-critical" : "text-soft"}>
                    {invoice.dueAt ? formatDate(invoice.dueAt) : "—"}
                  </Td>
                  <Td align="right" mono>{formatMoney(invoice.amountPence)}</Td>
                  <Td align="right">
                    <div className="flex items-center justify-end gap-2">
                      <Badge tone={TONE[invoice.status]}>{humanise(invoice.status)}</Badge>
                      <InvoiceStatusControl invoiceId={invoice.id} status={invoice.status} />
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}

        <Panel tone="sunken" className="mt-10 border-l-2 border-l-moss p-5">
          <p className="label pb-2 text-moss">Reconciliation</p>
          <p className="max-w-[86ch] text-[0.8125rem] leading-relaxed text-soft pretty">
            The accounting system is the source of truth for money. When the two disagree, it is
            right and this is wrong — update the record here to match, never the other way round.
          </p>
        </Panel>
      </div>
    </>
  );
}
