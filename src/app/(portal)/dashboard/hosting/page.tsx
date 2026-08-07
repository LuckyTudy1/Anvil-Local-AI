import { PortalHeader } from "@/components/portal/shell";
import { Badge, DetailList, EmptyState, Panel, Progress, StatusDot } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { requireClient } from "@/lib/auth";
import { HOSTING_PLAN_BY_KEY, INCLUDED_MAINTENANCE } from "@/lib/pricing";
import { formatDateLong, formatMoney, formatPercent, formatRelative, humanise } from "@/lib/utils";
import { getPortalHosting } from "@/server/portal-queries";
import type { ServerStatus } from "@prisma/client";

const SERVER_TONE: Record<ServerStatus, "positive" | "caution" | "critical" | "neutral"> = {
  OPERATIONAL: "positive",
  PROVISIONING: "caution",
  DEGRADED: "caution",
  MAINTENANCE: "caution",
  DOWN: "critical",
};

export default async function HostingPage() {
  const session = await requireClient();
  const accounts = await getPortalHosting(session.clientId);

  if (!accounts.length) {
    return (
      <>
        <PortalHeader index="05" title="Hosting" />
        <div className="px-6 py-10 lg:px-10">
          <EmptyState
            title="You host this yourself"
            body="You took the finished website and are running it wherever you like — which is exactly as it should be if that suits you. If you'd ever rather we looked after it, just say."
            action={
              <ButtonLink href="/dashboard/messages" variant="secondary" size="sm">
                Ask about managed hosting
              </ButtonLink>
            }
          />
        </div>
      </>
    );
  }

  return (
    <>
      <PortalHeader
        index="05"
        title="Hosting"
        lede="Your site's server, domain and renewal, all in one place. Hosting is billed once a year by invoice — never through this portal."
      />

      <div className="grid gap-14 px-6 py-10 lg:px-10">
        {accounts.map((account) => {
          const plan = HOSTING_PLAN_BY_KEY[account.plan];

          // How far through the paid year we are, so renewal is never a shock.
          const started = account.startedAt?.getTime() ?? Date.now();
          const renews = account.renewsAt?.getTime() ?? Date.now();
          const elapsed = renews > started ? ((Date.now() - started) / (renews - started)) * 100 : 0;

          return (
            <section key={account.id}>
              {/* Live status */}
              <Panel className="grid gap-8 p-6 sm:grid-cols-3 lg:p-8">
                <div>
                  <p className="label pb-3">Server</p>
                  <p className="flex items-center gap-2.5 font-display text-[1.375rem] leading-none tracking-[-0.02em]">
                    <StatusDot tone={SERVER_TONE[account.serverStatus]} live />
                    {humanise(account.serverStatus)}
                  </p>
                  <p className="pt-3 text-[0.8125rem] text-faint">
                    London · Checked {formatRelative(account.lastCheckedAt)}
                  </p>
                </div>

                <div>
                  <p className="label pb-3">Uptime</p>
                  <p className="tnum font-display text-[1.375rem] leading-none tracking-[-0.02em]">
                    {account.uptimePercent ? formatPercent(account.uptimePercent, 2) : "—"}
                  </p>
                  <p className="pt-3 text-[0.8125rem] text-faint">Rolling 90 days</p>
                </div>

                <div>
                  <p className="label pb-3">Account</p>
                  <p className="flex items-center gap-2.5 font-display text-[1.375rem] leading-none tracking-[-0.02em]">
                    <Badge tone={account.status === "ACTIVE" ? "positive" : "caution"}>
                      {humanise(account.status)}
                    </Badge>
                  </p>
                  <p className="tnum pt-3 text-[0.8125rem] text-faint">{account.reference}</p>
                </div>
              </Panel>

              {/* Renewal */}
              <div className="pt-10">
                <Progress
                  value={Math.max(0, Math.min(100, elapsed))}
                  label={`Current year — renews ${formatDateLong(account.renewsAt)}`}
                />
              </div>

              <div className="grid gap-10 pt-10 lg:grid-cols-2 lg:gap-14">
                <div>
                  <h2 className="label pb-5">Your plan</h2>
                  <DetailList
                    items={[
                      { label: "Plan", value: `${plan.name} — ${formatMoney(account.annualPence)} per year` },
                      { label: "Started", value: formatDateLong(account.startedAt) },
                      { label: "Renews", value: formatDateLong(account.renewsAt) },
                      {
                        label: "Auto-renew",
                        value: account.autoRenew
                          ? "On — we'll invoice you ahead of time"
                          : "Off — it will end at renewal",
                      },
                      { label: "Billing", value: "Annual invoice, emailed separately" },
                    ]}
                  />

                  <p className="pt-6 text-[0.8125rem] leading-relaxed text-faint pretty">
                    You can cancel at any point. We'll hand over your files, content and DNS
                    cleanly, and your domain was always registered in your name.
                  </p>
                </div>

                <div>
                  <h2 className="label pb-5">Your domain</h2>
                  {account.domains.length ? (
                    <DetailList
                      items={account.domains.flatMap((domain) => [
                        { label: "Domain", value: domain.name },
                        {
                          label: "DNS",
                          value: (
                            <Badge tone={domain.status === "CONNECTED" ? "positive" : "caution"}>
                              {humanise(domain.status)}
                            </Badge>
                          ),
                        },
                        {
                          label: "Certificate",
                          value: (
                            <Badge tone={domain.sslStatus === "ISSUED" ? "positive" : "caution"}>
                              {humanise(domain.sslStatus)}
                            </Badge>
                          ),
                        },
                        { label: "Registrar", value: domain.registrar ?? "—" },
                        { label: "Expires", value: formatDateLong(domain.expiresAt) },
                        { label: "Registered to", value: "You — we only connect it" },
                      ])}
                    />
                  ) : (
                    <EmptyState
                      title="No domain connected"
                      body="Buy your domain in your own name at any registrar, then send us the details and we'll connect it. We won't register it for you — domains held by agencies are how businesses get held to ransom."
                    />
                  )}
                </div>
              </div>

              {/* What's included free */}
              <div className="pt-12">
                <Panel tone="sunken" className="border-l-2 border-l-positive p-6 lg:p-8">
                  <p className="label pb-4 text-positive">Included, at no extra cost</p>
                  <ul className="grid gap-2.5 text-[0.9375rem] text-soft sm:grid-cols-2">
                    {INCLUDED_MAINTENANCE.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-[10px] h-px w-3 shrink-0 bg-positive" aria-hidden />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <p className="pt-6 text-[0.8125rem] leading-relaxed text-faint pretty">
                    We don't count these and we don't bill for them. Bigger work — new pages,
                    features, redesigns, integrations — is quoted before anything starts, so you
                    always know the number in advance.
                  </p>
                </Panel>
              </div>

              {/* Renewal history */}
              {account.invoices.length ? (
                <div className="pt-12">
                  <h2 className="label pb-5">Renewal history</h2>
                  <ul className="border-t border-line">
                    {account.invoices.map((invoice) => (
                      <li
                        key={invoice.id}
                        className="flex flex-wrap items-center gap-4 border-b border-line py-4"
                      >
                        <span className="tnum w-32 shrink-0 text-[0.8125rem] text-faint">
                          {invoice.reference}
                        </span>
                        <span className="min-w-0 flex-1 text-[0.875rem] text-ink">
                          {invoice.description}
                        </span>
                        <Badge tone={invoice.status === "PAID" ? "positive" : "caution"}>
                          {humanise(invoice.status)}
                        </Badge>
                        <span className="tnum w-24 shrink-0 text-right text-[0.875rem]">
                          {formatMoney(invoice.amountPence)}
                        </span>
                        {invoice.externalUrl ? (
                          <a
                            href={invoice.externalUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="link-wipe shrink-0 text-[0.8125rem] text-oxide"
                          >
                            View invoice
                          </a>
                        ) : (
                          <span className="w-[5.5rem] shrink-0" />
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </>
  );
}
