import { AdminHeader } from "@/components/admin/shell";
import { BarChart, LineChart, Ring, StackedBar } from "@/components/ui/charts";
import { DataTable, Panel, Stat, Td, Th } from "@/components/ui/primitives";
import { db } from "@/lib/db";
import { HOSTING_PLAN_BY_KEY } from "@/lib/pricing";
import { formatMoney, formatMoneyCompact, formatPercent, humanise, rateOf } from "@/lib/utils";
import { getAdminOverview } from "@/server/admin-queries";

/**
 * Analytics.
 *
 * Four questions the studio actually needs answered: are enquiries turning into
 * work, is each client worth more than the last, are hosting clients staying,
 * and where does the money come from. Everything else is decoration.
 */
export default async function AdminAnalyticsPage() {
  const data = await getAdminOverview();

  const [clients, projects, hosting, appointments, changeRequests] = await Promise.all([
    db.client.findMany({ select: { id: true, createdAt: true, status: true, businessType: true } }),
    db.project.findMany({ select: { approvedAt: true, agreedPence: true, createdAt: true, previewReleasedAt: true } }),
    db.hostingAccount.findMany({ select: { plan: true, status: true, annualPence: true, startedAt: true, cancelledAt: true } }),
    db.appointment.findMany({ select: { type: true, status: true, createdAt: true } }),
    db.changeRequest.findMany({ select: { billable: true, quotedPence: true, hoursSpent: true } }),
  ]);

  // Funnel — the numbers that matter for a trust-first sales model.
  const briefs = clients.length;
  const discoveryHeld = appointments.filter((a) => a.type === "DISCOVERY" && a.status === "COMPLETED").length;
  const previewsReleased = projects.filter((p) => p.previewReleasedAt).length;
  const signed = projects.filter((p) => p.approvedAt).length;

  // Rates are null until there is a denominator. An empty funnel reports
  // "no data", never 0% or 100%.
  const funnel = [
    { label: "Briefs received", value: briefs, rate: briefs > 0 ? 100 : null },
    { label: "Discovery held", value: discoveryHeld, rate: rateOf(discoveryHeld, briefs) },
    { label: "Preview released", value: previewsReleased, rate: rateOf(previewsReleased, briefs) },
    { label: "Signed", value: signed, rate: rateOf(signed, briefs) },
  ];

  // Preview → signed is the number that proves the free-preview model works.
  const previewConversion = rateOf(signed, previewsReleased);

  const signedValues = projects.filter((p) => p.agreedPence).map((p) => p.agreedPence!);
  const averageProject = signedValues.length
    ? signedValues.reduce((a, b) => a + b, 0) / signedValues.length
    : 0;

  const activeHosting = hosting.filter((h) => h.status === "ACTIVE");
  const recurring = activeHosting.reduce((total, account) => total + account.annualPence, 0);
  const churn = rateOf(hosting.filter((h) => h.status === "CANCELLED").length, hosting.length);

  // Lifetime value: project revenue plus every renewal a retained client pays.
  const lifetimeValue = clients.length ? (data.revenue.thisYear + recurring) / clients.length : null;

  const billableChanges = changeRequests.filter((c) => c.billable);
  const changeRevenue = billableChanges.reduce((total, c) => total + (c.quotedPence ?? 0), 0);
  const changeHours = changeRequests.reduce((total, c) => total + (c.hoursSpent ?? 0), 0);

  // Enquiries by month, twelve months back.
  const now = new Date();
  const enquiryMonths = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 1));
    const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
    return {
      label: new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(date),
      value: clients.filter((client) => client.createdAt >= date && client.createdAt < next).length,
    };
  });

  const sectors = Object.entries(
    clients.reduce<Record<string, number>>((acc, client) => {
      acc[client.businessType] = (acc[client.businessType] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  const planMix = (["ESSENTIAL", "BUSINESS", "COMMERCE"] as const).map((plan) => ({
    plan,
    count: activeHosting.filter((account) => account.plan === plan).length,
    value: activeHosting
      .filter((account) => account.plan === plan)
      .reduce((total, account) => total + account.annualPence, 0),
  }));

  return (
    <>
      <AdminHeader
        title="Analytics"
        lede="Conversion, value per client and hosting retention — the four numbers that tell you whether the trust-first model is working."
      />

      <div className="px-6 py-8 lg:px-8">
        <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Preview → signed"
            value={previewConversion === null ? "—" : formatPercent(previewConversion, 0)}
            note={previewsReleased > 0 ? `${signed} of ${previewsReleased} previews` : "No previews released yet"}
            tone="oxide"
          />
          <Stat
            label="Average project"
            value={signedValues.length ? formatMoneyCompact(averageProject) : "—"}
            note={signedValues.length ? `${signedValues.length} signed` : "Nothing signed yet"}
          />
          <Stat label="Annual recurring" value={formatMoneyCompact(recurring)} note={`${activeHosting.length} hosting clients`} />
          <Stat
            label="Hosting churn"
            value={churn === null ? "—" : formatPercent(churn, 1)}
            note={hosting.length > 0 ? "All time" : "No hosting accounts yet"}
            tone={churn === null ? "neutral" : churn > 10 ? "critical" : "positive"}
          />
        </section>

        {/* Funnel */}
        <section className="pt-14">
          <h2 className="label pb-6">The funnel</h2>
          <ul className="grid gap-3">
            {funnel.map((step, index) => (
              <li key={step.label} className="flex items-center gap-5">
                <span className="w-40 shrink-0 text-[0.875rem] text-ink">{step.label}</span>
                <span className="h-7 flex-1 bg-sunken">
                  <span
                    className={`flex h-full items-center justify-end px-2 ${
                      index === funnel.length - 1 ? "bg-oxide" : "bg-ink/25"
                    }`}
                    style={{ width: `${Math.max(step.rate ?? 0, step.value > 0 ? 4 : 0)}%` }}
                  >
                    <span
                      className={`tnum text-[0.6875rem] ${
                        index === funnel.length - 1 ? "text-white" : "text-ink"
                      }`}
                    >
                      {step.value}
                    </span>
                  </span>
                </span>
                <span className="tnum w-14 shrink-0 text-right text-[0.8125rem] text-faint">
                  {step.rate === null ? "—" : formatPercent(step.rate, 0)}
                </span>
              </li>
            ))}
          </ul>

          <Panel tone="sunken" className="mt-8 border-l-2 border-l-oxide p-5">
            <p className="max-w-[80ch] text-[0.8125rem] leading-relaxed text-soft pretty">
              <strong className="text-ink">Preview → signed is the number that matters.</strong>{" "}
              Everything before it is free work we chose to carry; everything after it is revenue.
              If this figure falls, the model is failing at the point of the pitch, not the point of
              the brief.
            </p>
          </Panel>
        </section>

        {/* Trends */}
        <section className="grid gap-12 pt-14 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="label pb-6">Enquiries · 12 months</h2>
            <LineChart data={enquiryMonths} height={190} format={(value) => `${value} briefs`} />
          </div>
          <div>
            <h2 className="label pb-6">Revenue collected · 12 months</h2>
            <BarChart
              data={data.revenue.monthly.map((month) => ({ label: month.label, value: month.value }))}
              height={190}
              format={formatMoney}
            />
          </div>
        </section>

        {/* Value + retention */}
        <section className="grid gap-12 pt-14 lg:grid-cols-[1fr_1fr_1.2fr] lg:gap-10">
          <Ring value={previewConversion} label="Preview conversion" caption="Free work that became revenue" tone="oxide" />
          <Ring value={churn === null ? null : 100 - churn} label="Hosting retention" caption="Accounts still with us" tone="moss" />

          <div>
            <h2 className="label pb-5">Value per client</h2>
            <dl className="divide-y divide-line border-t border-line">
              {[
                ["Average project", signedValues.length ? formatMoney(averageProject) : "—"],
                ["Annual hosting", activeHosting.length ? formatMoney(recurring / activeHosting.length) : "—"],
                ["Billable changes", billableChanges.length ? formatMoney(changeRevenue / billableChanges.length) : "—"],
                ["Estimated annual value", lifetimeValue === null ? "—" : formatMoney(lifetimeValue)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between py-3">
                  <dt className="text-[0.8125rem] text-soft">{label}</dt>
                  <dd className="tnum text-[0.875rem] text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Mix */}
        <section className="grid gap-12 pt-14 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="label pb-6">Hosting plan mix</h2>
            {activeHosting.length ? (
              <>
                <StackedBar
                  segments={planMix
                    .filter((entry) => entry.count > 0)
                    .map((entry, index) => ({
                      label: HOSTING_PLAN_BY_KEY[entry.plan].name,
                      value: entry.value,
                      tone: (["oxide", "moss", "brass"] as const)[index] ?? "ink",
                    }))}
                />
                <DataTable className="pt-8">
                  <thead>
                    <tr>
                      <Th>Plan</Th>
                      <Th align="right">Clients</Th>
                      <Th align="right">Annual value</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {planMix.map((entry) => (
                      <tr key={entry.plan}>
                        <Td>{HOSTING_PLAN_BY_KEY[entry.plan].name}</Td>
                        <Td align="right" mono>{entry.count}</Td>
                        <Td align="right" mono>{formatMoney(entry.value)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </>
            ) : (
              <p className="text-[0.875rem] text-faint">No active hosting accounts.</p>
            )}
          </div>

          <div>
            <h2 className="label pb-6">Where the work comes from</h2>
            <ul className="border-t border-line">
              {sectors.slice(0, 8).map(([sector, count]) => (
                <li key={sector} className="flex items-center gap-4 border-b border-line py-2.5">
                  <span className="w-48 shrink-0 truncate text-[0.8125rem] text-ink">{sector}</span>
                  <span className="h-1.5 flex-1 bg-sunken">
                    <span
                      className="block h-full bg-moss"
                      style={{ width: `${(count / (sectors[0]?.[1] ?? 1)) * 100}%` }}
                    />
                  </span>
                  <span className="tnum w-6 shrink-0 text-right text-[0.8125rem] text-faint">{count}</span>
                </li>
              ))}
            </ul>

            <div className="pt-8">
              <h2 className="label pb-4">Maintenance load</h2>
              <dl className="divide-y divide-line border-t border-line">
                {[
                  ["Change requests, all time", String(changeRequests.length)],
                  ["Of which billable", String(billableChanges.length)],
                  ["Absorbed free", String(changeRequests.length - billableChanges.length)],
                  ["Hours logged", `${changeHours.toFixed(1)}h`],
                  ["Billable revenue", formatMoney(changeRevenue)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between py-3">
                    <dt className="text-[0.8125rem] text-soft">{label}</dt>
                    <dd className="tnum text-[0.875rem] text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* Client status spread */}
        <section className="pt-14">
          <h2 className="label pb-6">Clients by status</h2>
          <div className="flex flex-wrap gap-x-10 gap-y-4">
            {Object.entries(
              clients.reduce<Record<string, number>>((acc, client) => {
                acc[client.status] = (acc[client.status] ?? 0) + 1;
                return acc;
              }, {}),
            ).map(([status, count]) => (
              <div key={status}>
                <p className="label pb-1.5">{humanise(status)}</p>
                <p className="tnum font-display text-[1.5rem] leading-none tracking-[-0.03em]">{count}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
