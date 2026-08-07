import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { BarChart, LineChart, Ring, StackedBar } from "@/components/ui/charts";
import { Badge, DataTable, EmptyState, Panel, Stat, StatusDot, Td, Th } from "@/components/ui/primitives";
import { PIPELINE_STAGES, getAdminOverview } from "@/server/admin-queries";
import { STAGE_LABEL } from "@/server/portal-queries";
import {
  formatDateLong,
  formatMoney,
  formatMoneyCompact,
  formatPercent,
  formatRelative,
  formatTime,
  humanise,
} from "@/lib/utils";

export default async function AdminOverview() {
  const data = await getAdminOverview();

  const revenueSegments = [
    { label: "Projects", value: data.revenue.byKind.PROJECT ?? 0, tone: "oxide" as const },
    { label: "Hosting", value: data.revenue.byKind.HOSTING ?? 0, tone: "moss" as const },
    { label: "Changes", value: data.revenue.byKind.CHANGE_REQUEST ?? 0, tone: "brass" as const },
    { label: "Add-ons", value: data.revenue.byKind.ADD_ON ?? 0, tone: "ink" as const },
  ].filter((segment) => segment.value > 0);

  return (
    <>
      <AdminHeader
        title="Overview"
        lede={`${data.clients.total} clients · ${data.pipeline.projects.length} projects in flight · ${data.hosting.active} on hosting`}
      />

      <div className="px-6 py-8 lg:px-8">
        {/* Headline figures */}
        <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {/* The delta only appears once there is a prior year to compare
              against — "0% vs last year" from an empty table is a fiction. */}
          <Stat
            label={`Revenue ${new Date().getUTCFullYear()}`}
            value={formatMoneyCompact(data.revenue.thisYear)}
            delta={
              data.revenue.change !== null
                ? {
                    value: formatPercent(Math.abs(data.revenue.change), 0),
                    direction: data.revenue.change >= 0 ? "up" : "down",
                  }
                : undefined
            }
            note={data.revenue.change !== null ? "vs same point last year" : "No prior year to compare"}
          />
          <Stat
            label="Outstanding"
            value={formatMoneyCompact(data.outstanding.total)}
            note={`${data.outstanding.count} invoice${data.outstanding.count === 1 ? "" : "s"} · ${formatMoney(data.outstanding.overdueTotal)} overdue`}
            tone={data.outstanding.overdueTotal > 0 ? "critical" : "neutral"}
          />
          <Stat
            label="Pipeline value"
            value={formatMoneyCompact(data.pipeline.value)}
            note={`${data.pipeline.projects.length} active projects`}
          />
          <Stat
            label="New enquiries"
            value={String(data.clients.newThisPeriod)}
            delta={
              data.clients.changeVsLastPeriod !== null
                ? {
                    value: formatPercent(Math.abs(data.clients.changeVsLastPeriod), 0),
                    direction: data.clients.changeVsLastPeriod >= 0 ? "up" : "down",
                  }
                : undefined
            }
            note="last 30 days"
          />
        </section>

        {/* Revenue */}
        <section className="grid gap-10 pt-12 lg:grid-cols-[1.6fr_1fr] lg:gap-14">
          <div>
            <div className="flex items-baseline justify-between pb-6">
              <h2 className="label">Revenue collected · 12 months</h2>
              <Link href="/admin/analytics" className="link-wipe text-[0.8125rem] text-oxide">
                Analytics
              </Link>
            </div>
            <BarChart
              data={data.revenue.monthly.map((month) => ({ label: month.label, value: month.value }))}
              height={180}
              format={(value) => formatMoney(value)}
            />
            {revenueSegments.length ? (
              <div className="pt-8">
                <p className="label pb-4">Where it came from</p>
                <StackedBar segments={revenueSegments} />
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-6 lg:grid-cols-1 lg:gap-10">
            <Ring
              value={data.clients.conversionRate}
              label="Brief → signed"
              caption={`${data.clients.total} briefs all time`}
              tone="oxide"
            />
            <Ring
              value={data.hosting.churnRate === null ? null : 100 - data.hosting.churnRate}
              label="Hosting retention"
              caption={`${data.hosting.active} active · ${data.hosting.cancelled} lapsed`}
              tone="moss"
            />
          </div>
        </section>

        {/* Diary + pipeline */}
        <section className="grid gap-10 pt-14 lg:grid-cols-2 lg:gap-14">
          <div>
            <div className="flex items-baseline justify-between pb-5">
              <h2 className="label">Next in the diary</h2>
              <Link href="/admin/calendar" className="link-wipe text-[0.8125rem] text-oxide">
                Full diary
              </Link>
            </div>

            {data.appointments.length ? (
              <ul className="border-t border-line">
                {data.appointments.map((appointment) => (
                  <li key={appointment.id} className="flex items-center gap-4 border-b border-line py-3">
                    <span className="tnum w-24 shrink-0 text-[0.8125rem] text-ink">
                      {formatTime(appointment.startsAt, appointment.timezone)}
                    </span>
                    <span className="w-28 shrink-0 text-[0.75rem] text-faint">
                      {formatDateLong(appointment.startsAt, appointment.timezone).replace(/,.*$/, "")}
                    </span>
                    <Link
                      href={`/admin/clients/${appointment.clientId}`}
                      className="link-wipe min-w-0 flex-1 truncate text-[0.875rem] text-ink"
                    >
                      {appointment.client.businessName}
                    </Link>
                    <Badge tone={appointment.type === "FINAL_REVIEW" ? "oxide" : "neutral"}>
                      {humanise(appointment.type)}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Diary is clear" body="No appointments booked. The calendar is open from 6pm on weekdays and 10am at weekends." />
            )}
          </div>

          <div>
            <div className="flex items-baseline justify-between pb-5">
              <h2 className="label">Pipeline</h2>
              <Link href="/admin/pipeline" className="link-wipe text-[0.8125rem] text-oxide">
                Board
              </Link>
            </div>

            <ul className="border-t border-line">
              {data.pipeline.stageCounts
                .filter((entry) => entry.count > 0)
                .map((entry) => {
                  const max = Math.max(...data.pipeline.stageCounts.map((s) => s.count), 1);
                  return (
                    <li key={entry.stage} className="flex items-center gap-4 border-b border-line py-3">
                      <span className="w-32 shrink-0 text-[0.8125rem] text-ink">
                        {STAGE_LABEL[entry.stage]}
                      </span>
                      <span className="h-1.5 flex-1 bg-sunken">
                        <span
                          className="block h-full bg-oxide"
                          style={{ width: `${(entry.count / max) * 100}%` }}
                        />
                      </span>
                      <span className="tnum w-6 shrink-0 text-right text-[0.8125rem]">{entry.count}</span>
                    </li>
                  );
                })}
              {data.pipeline.stageCounts.every((entry) => entry.count === 0) ? (
                <li className="py-8 text-center text-[0.875rem] text-faint">No active projects.</li>
              ) : null}
            </ul>
          </div>
        </section>

        {/* Renewals due */}
        {data.hosting.renewalsDue.length ? (
          <section className="pt-14">
            <div className="flex items-baseline justify-between pb-5">
              <h2 className="label">Renewals due within 60 days</h2>
              <Link href="/admin/hosting" className="link-wipe text-[0.8125rem] text-oxide">
                All hosting
              </Link>
            </div>

            <DataTable>
              <thead>
                <tr>
                  <Th>Client</Th>
                  <Th>Reference</Th>
                  <Th>Plan</Th>
                  <Th>Renews</Th>
                  <Th align="right">Annual</Th>
                  <Th align="right">Status</Th>
                </tr>
              </thead>
              <tbody>
                {data.hosting.renewalsDue.map((account) => (
                  <tr key={account.id}>
                    <Td>
                      <Link href={`/admin/clients/${account.clientId}`} className="link-wipe text-ink">
                        {account.client.businessName}
                      </Link>
                    </Td>
                    <Td mono className="text-faint">{account.reference}</Td>
                    <Td>{humanise(account.plan)}</Td>
                    <Td>{formatDateLong(account.renewsAt)}</Td>
                    <Td align="right" mono>{formatMoney(account.annualPence)}</Td>
                    <Td align="right">
                      <span className="inline-flex items-center gap-2">
                        <StatusDot tone={account.serverStatus === "OPERATIONAL" ? "positive" : "caution"} />
                        {humanise(account.serverStatus)}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </section>
        ) : null}

        {/* Activity */}
        <section className="pt-14">
          <h2 className="label pb-5">Recent activity</h2>
          {data.activity.length ? (
            <ul className="border-t border-line">
              {data.activity.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line py-3">
                  <span className="w-24 shrink-0 text-[0.75rem] text-faint">
                    {formatRelative(entry.createdAt)}
                  </span>
                  <span className="min-w-0 flex-1 text-[0.875rem] text-soft">{entry.summary}</span>
                  {entry.client ? (
                    <Link
                      href={`/admin/clients/${entry.clientId}`}
                      className="tnum link-wipe shrink-0 text-[0.75rem] text-faint"
                    >
                      {entry.client.orderNumber}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing yet" body="Client actions and studio changes appear here as they happen." />
          )}
        </section>

        {/* The one thing this platform deliberately does not do. */}
        <Panel tone="sunken" className="mt-14 border-l-2 border-l-moss p-5">
          <p className="label pb-2 text-moss">A reminder about billing</p>
          <p className="max-w-[80ch] text-[0.8125rem] leading-relaxed text-soft pretty">
            Halden takes no payments. Every invoice below is a <em>record</em> of one raised in the
            external accounting system — marking something paid here changes reporting, not money.
            Reconcile against the accounting system, not against this table.
          </p>
        </Panel>
      </div>
    </>
  );
}
