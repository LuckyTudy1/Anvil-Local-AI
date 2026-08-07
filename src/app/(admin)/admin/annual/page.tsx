import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { AnnualControls } from "@/components/admin/annual-controls";
import { Badge, DataTable, EmptyState, Panel, Stat, Td, Th } from "@/components/ui/primitives";
import { formatDate, formatMoney, formatMoneyCompact } from "@/lib/utils";
import { buildAnnualLedger, getAvailableReportYears } from "@/server/admin-queries";

/**
 * Year-end billing.
 *
 * Rebuilt live from invoices and change requests each time it loads, so the
 * numbers are always current. "Snapshot" freezes them into AnnualReport rows —
 * the version you can point at six months later when a client queries a
 * renewal price.
 */
export default async function AdminAnnualPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const params = await searchParams;
  const years = await getAvailableReportYears();
  const year = Number(params.year) || years[0] || new Date().getUTCFullYear();
  const ledger = await buildAnnualLedger(year);

  return (
    <>
      <AdminHeader
        title="Year end"
        lede="Revenue per client for the year, with a suggested renewal price for each hosting account. Export the ledger, then raise the actual invoices in the accounting system."
        action={<AnnualControls year={year} years={years} />}
      />

      <div className="px-6 py-8 lg:px-8">
        <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label={`Total ${year}`} value={formatMoneyCompact(ledger.totals.totalPence)} note="Collected" />
          <Stat label="Hosting" value={formatMoneyCompact(ledger.totals.hostingPence)} note="Annual renewals" />
          <Stat label="Change requests" value={formatMoneyCompact(ledger.totals.changesPence)} note="Billable work" />
          <Stat label="Projects" value={formatMoneyCompact(ledger.totals.projectPence)} note="Builds and add-ons" />
          <Stat
            label="Outstanding"
            value={formatMoneyCompact(ledger.totals.outstandingPence)}
            note="Sent or overdue"
            tone={ledger.totals.outstandingPence > 0 ? "critical" : "positive"}
          />
        </section>

        <Panel tone="sunken" className="mt-10 border-l-2 border-l-moss p-5">
          <p className="label pb-2 text-moss">How renewals actually happen</p>
          <p className="max-w-[86ch] text-[0.8125rem] leading-relaxed text-soft pretty">
            The suggested price rises with inflation and with how much billable work a client
            generated — heavy accounts cost more to carry — and is capped at 25% so nobody opens an
            invoice to a nasty surprise. Sending a notice emails the client and writes a draft
            record here; the payable invoice is still raised in the accounting system.
          </p>
        </Panel>

        <section className="pt-12">
          {ledger.rows.length === 0 ? (
            <EmptyState
              title={`Nothing for ${year}`}
              body="No invoices or hosting accounts fall in this year. Try another year from the picker above."
            />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <Th>Client</Th>
                  <Th align="right">Hosting</Th>
                  <Th align="right">Changes</Th>
                  <Th align="right">Projects</Th>
                  <Th align="right">Total</Th>
                  <Th align="right">Outstanding</Th>
                  <Th align="right">Free / paid</Th>
                  <Th align="right">Renewal</Th>
                  <Th align="right">Notice</Th>
                </tr>
              </thead>
              <tbody>
                {ledger.rows.map((row) => {
                  const account = row.client.hosting[0];
                  const uplift =
                    row.currentAnnualPence > 0
                      ? ((row.suggestedRenewalPence - row.currentAnnualPence) / row.currentAnnualPence) * 100
                      : 0;

                  return (
                    <tr key={row.client.id}>
                      <Td>
                        <Link href={`/admin/clients/${row.client.id}`} className="link-wipe text-ink">
                          {row.client.businessName}
                        </Link>
                        <span className="tnum block pt-0.5 text-[0.6875rem] text-faint">
                          {row.client.orderNumber}
                          {row.saved ? ` · snapshotted ${formatDate(row.saved.generatedAt)}` : ""}
                        </span>
                      </Td>
                      <Td align="right" mono>{row.hostingPence ? formatMoney(row.hostingPence) : "—"}</Td>
                      <Td align="right" mono>{row.changesPence ? formatMoney(row.changesPence) : "—"}</Td>
                      <Td align="right" mono>{row.projectPence ? formatMoney(row.projectPence) : "—"}</Td>
                      <Td align="right" mono className="text-ink">{formatMoney(row.totalPence)}</Td>
                      <Td align="right" mono className={row.outstandingPence > 0 ? "text-critical" : "text-faint"}>
                        {row.outstandingPence ? formatMoney(row.outstandingPence) : "—"}
                      </Td>
                      <Td align="right" mono className="text-faint">
                        {row.minorChanges} / {row.majorChanges}
                      </Td>
                      <Td align="right">
                        {row.suggestedRenewalPence > 0 ? (
                          <>
                            <span className="tnum text-ink">{formatMoney(row.suggestedRenewalPence)}</span>
                            {uplift > 0 ? (
                              <span className="tnum block pt-0.5 text-[0.6875rem] text-oxide">
                                +{uplift.toFixed(0)}% on {formatMoney(row.currentAnnualPence)}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-faint">—</span>
                        )}
                      </Td>
                      <Td align="right">
                        {account ? (
                          <AnnualControls.SendNotice
                            hostingId={account.id}
                            suggestedPounds={row.suggestedRenewalPence / 100}
                          />
                        ) : (
                          <Badge>No hosting</Badge>
                        )}
                      </Td>
                    </tr>
                  );
                })}

                <tr className="border-t-2 border-line-strong">
                  <Td className="font-medium text-ink">Total</Td>
                  <Td align="right" mono className="text-ink">{formatMoney(ledger.totals.hostingPence)}</Td>
                  <Td align="right" mono className="text-ink">{formatMoney(ledger.totals.changesPence)}</Td>
                  <Td align="right" mono className="text-ink">{formatMoney(ledger.totals.projectPence)}</Td>
                  <Td align="right" mono className="text-ink">{formatMoney(ledger.totals.totalPence)}</Td>
                  <Td align="right" mono className="text-critical">{formatMoney(ledger.totals.outstandingPence)}</Td>
                  <Td />
                  <Td align="right" mono className="text-oxide">
                    {formatMoney(ledger.totals.suggestedRenewalPence)}
                  </Td>
                  <Td />
                </tr>
              </tbody>
            </DataTable>
          )}
        </section>
      </div>
    </>
  );
}
