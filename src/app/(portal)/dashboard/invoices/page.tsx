import { PortalHeader } from "@/components/portal/shell";
import { Badge, EmptyState, Panel } from "@/components/ui/primitives";
import { requireClient } from "@/lib/auth";
import { formatDate, formatMoney, humanise } from "@/lib/utils";
import { getPortalInvoices } from "@/server/portal-queries";
import type { InvoiceStatus } from "@prisma/client";

const TONE: Record<InvoiceStatus, "positive" | "caution" | "critical" | "neutral"> = {
  PAID: "positive",
  SENT: "caution",
  OVERDUE: "critical",
  DRAFT: "neutral",
  VOID: "neutral",
};

export default async function InvoicesPage() {
  const session = await requireClient();
  const invoices = await getPortalInvoices(session.clientId);
  const outstanding = invoices.filter((i) => i.status === "SENT" || i.status === "OVERDUE");

  return (
    <>
      <PortalHeader
        index={invoices.some((i) => i.kind === "HOSTING") ? "07" : "05"}
        title="Invoices"
        lede="A record of everything we've invoiced you for. Payment happens on the invoice itself — this portal never takes card details."
      />

      <div className="px-6 py-10 lg:px-10">
        <Panel className="flex flex-wrap items-center justify-between gap-6 border-l-2 border-l-oxide p-6">
          <div>
            <p className="label pb-2">Outstanding</p>
            <p className="max-w-[56ch] text-[0.875rem] leading-relaxed text-soft pretty">
              {outstanding.length
                ? "Open the invoice to pay it. The link goes to our accounting system, which is the only place a payment is ever taken."
                : "Nothing outstanding. Everything we've raised has been settled."}
            </p>
          </div>
          <p className="tnum font-display text-[2.25rem] leading-none tracking-[-0.04em]">
            {formatMoney(outstanding.reduce((total, invoice) => total + invoice.amountPence, 0))}
          </p>
        </Panel>

        <div className="pt-10">
          {invoices.length === 0 ? (
            <EmptyState
              title="No invoices yet"
              body="You haven't been invoiced for anything. You'll see your finished website in full, free, before there is ever a number to discuss."
            />
          ) : (
            <ul className="border-t border-line">
              {invoices.map((invoice) => (
                <li key={invoice.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line py-4">
                  <span className="tnum w-36 shrink-0 text-[0.8125rem] text-faint">{invoice.reference}</span>
                  <span className="min-w-0 flex-1 text-[0.9375rem] text-ink">{invoice.description}</span>
                  <span className="w-28 shrink-0 text-[0.75rem] text-faint">{humanise(invoice.kind)}</span>
                  <span className="w-24 shrink-0 text-[0.75rem] text-faint">{formatDate(invoice.issuedAt)}</span>
                  <Badge tone={TONE[invoice.status]}>{humanise(invoice.status)}</Badge>
                  <span className="tnum w-24 shrink-0 text-right text-[0.9375rem]">
                    {formatMoney(invoice.amountPence)}
                  </span>
                  {invoice.externalUrl && invoice.status !== "PAID" ? (
                    <a
                      href={invoice.externalUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="link-wipe w-24 shrink-0 text-right text-[0.8125rem] text-oxide"
                    >
                      Pay invoice
                    </a>
                  ) : (
                    <span className="w-24 shrink-0" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
