import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { HostingControls } from "@/components/admin/hosting-controls";
import { Badge, DataTable, EmptyState, Stat, StatusDot, Td, Th } from "@/components/ui/primitives";
import { formatDateLong, formatMoney, formatRelative, humanise } from "@/lib/utils";
import { getAdminHosting } from "@/server/admin-queries";

export default async function AdminHostingPage() {
  const accounts = await getAdminHosting();

  const active = accounts.filter((account) => account.status === "ACTIVE");
  const annualRecurring = active.reduce((total, account) => total + account.annualPence, 0);
  const degraded = accounts.filter(
    (account) => account.status === "ACTIVE" && account.serverStatus !== "OPERATIONAL",
  );
  const dueSoon = active.filter(
    (account) => account.renewsAt && account.renewsAt.getTime() < Date.now() + 60 * 86_400_000,
  );

  return (
    <>
      <AdminHeader
        title="Hosting"
        lede="Every managed account, its server state and its renewal date. Renewal invoices are raised in the accounting system — this console tracks them, it doesn't bill."
      />

      <div className="px-6 py-8 lg:px-8">
        <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Active accounts" value={String(active.length)} note={`${accounts.length} all time`} />
          <Stat
            label="Annual recurring"
            value={formatMoney(annualRecurring)}
            note="Contracted, before renewals uplift"
          />
          <Stat
            label="Renewals within 60 days"
            value={String(dueSoon.length)}
            note={dueSoon.length ? "Send notices from Year end" : "Nothing imminent"}
            tone={dueSoon.length ? "oxide" : "neutral"}
          />
          <Stat
            label="Servers needing attention"
            value={String(degraded.length)}
            tone={degraded.length ? "critical" : "positive"}
            note={degraded.length ? "Not operational" : "All operational"}
          />
        </section>

        <section className="pt-12">
          {accounts.length === 0 ? (
            <EmptyState
              title="No hosting accounts"
              body="Activate managed hosting from a client's record once their site is ready to launch."
            />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <Th>Client</Th>
                  <Th>Reference</Th>
                  <Th>Plan</Th>
                  <Th>Domain</Th>
                  <Th>Server</Th>
                  <Th>Renews</Th>
                  <Th align="right">Annual</Th>
                  <Th align="right">Controls</Th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id} className="align-top">
                    <Td>
                      <Link href={`/admin/clients/${account.clientId}`} className="link-wipe text-ink">
                        {account.client.businessName}
                      </Link>
                      <span className="tnum block pt-0.5 text-[0.75rem] text-faint">
                        {account.client.orderNumber}
                      </span>
                    </Td>
                    <Td mono className="text-faint">{account.reference}</Td>
                    <Td>
                      <Badge tone={account.status === "ACTIVE" ? "positive" : account.status === "CANCELLED" ? "critical" : "caution"}>
                        {humanise(account.plan)}
                      </Badge>
                      <span className="block pt-1 text-[0.6875rem] text-faint">{humanise(account.status)}</span>
                    </Td>
                    <Td>
                      {account.domains.length ? (
                        account.domains.map((domain) => (
                          <span key={domain.id} className="block">
                            <span className="text-[0.8125rem] text-ink">{domain.name}</span>
                            <span className="block pt-0.5 text-[0.6875rem] text-faint">
                              {humanise(domain.status)} · SSL {humanise(domain.sslStatus).toLowerCase()}
                            </span>
                          </span>
                        ))
                      ) : (
                        <span className="text-faint">Not connected</span>
                      )}
                    </Td>
                    <Td>
                      <span className="inline-flex items-center gap-2 text-[0.8125rem]">
                        <StatusDot
                          tone={
                            account.serverStatus === "OPERATIONAL"
                              ? "positive"
                              : account.serverStatus === "DOWN"
                                ? "critical"
                                : "caution"
                          }
                          live={account.status === "ACTIVE"}
                        />
                        {humanise(account.serverStatus)}
                      </span>
                      <span className="block pt-0.5 text-[0.6875rem] text-faint">
                        {account.uptimePercent ? `${account.uptimePercent}% uptime` : "No data"} ·{" "}
                        {formatRelative(account.lastCheckedAt)}
                      </span>
                    </Td>
                    <Td className="text-soft">
                      {formatDateLong(account.renewsAt)}
                      {account.invoices.length ? (
                        <span className="block pt-0.5 text-[0.6875rem] text-critical">
                          {account.invoices.length} unpaid
                        </span>
                      ) : null}
                    </Td>
                    <Td align="right" mono>
                      {formatMoney(account.annualPence)}
                      <span className="block pt-0.5 text-[0.6875rem] font-normal text-faint">
                        {account.autoRenew ? "auto-renews" : "ends at renewal"}
                      </span>
                    </Td>
                    <Td align="right">
                      <HostingControls
                        hostingId={account.id}
                        status={account.status}
                        serverStatus={account.serverStatus}
                        autoRenew={account.autoRenew}
                      />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </section>
      </div>
    </>
  );
}
