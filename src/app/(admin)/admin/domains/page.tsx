import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { DomainControls } from "@/components/admin/domain-controls";
import { Badge, DataTable, EmptyState, Stat, Td, Th } from "@/components/ui/primitives";
import { formatDateLong, humanise } from "@/lib/utils";
import { getAdminDomains } from "@/server/admin-queries";

export default async function AdminDomainsPage() {
  const domains = await getAdminDomains();

  const connected = domains.filter((domain) => domain.status === "CONNECTED");
  const pending = domains.filter((domain) => domain.status !== "CONNECTED" && domain.status !== "ERROR");
  const errored = domains.filter((domain) => domain.status === "ERROR");
  const expiringSoon = domains.filter(
    (domain) => domain.expiresAt && domain.expiresAt.getTime() < Date.now() + 60 * 86_400_000,
  );

  return (
    <>
      <AdminHeader
        title="Domains"
        lede="Every domain is registered in the client's own name — we hold DNS, never the registration. This is where we track whether it's pointed at us yet."
      />

      <div className="px-6 py-8 lg:px-8">
        <section className="grid gap-x-8 gap-y-6 pb-12 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Connected" value={String(connected.length)} tone="positive" note="Resolving to our edge" />
          <Stat label="Awaiting DNS" value={String(pending.length)} tone={pending.length ? "caution" : "neutral"} note="Client action needed" />
          <Stat label="Errors" value={String(errored.length)} tone={errored.length ? "critical" : "neutral"} note="Needs investigation" />
          <Stat label="Expiring in 60 days" value={String(expiringSoon.length)} tone={expiringSoon.length ? "oxide" : "neutral"} note="Remind the client to renew" />
        </section>

        {domains.length === 0 ? (
          <EmptyState title="No domains" body="Domains appear here once a hosting account is activated." />
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Domain</Th>
                <Th>Client</Th>
                <Th>Registrar</Th>
                <Th>DNS</Th>
                <Th>Certificate</Th>
                <Th>Expires</Th>
                <Th align="right">Update</Th>
              </tr>
            </thead>
            <tbody>
              {domains.map((domain) => (
                <tr key={domain.id}>
                  <Td>
                    <a
                      href={`https://${domain.name}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="link-wipe text-ink"
                    >
                      {domain.name}
                    </a>
                  </Td>
                  <Td>
                    <Link href={`/admin/clients/${domain.clientId}`} className="link-wipe text-soft">
                      {domain.client.businessName}
                    </Link>
                    <span className="tnum block pt-0.5 text-[0.6875rem] text-faint">
                      {domain.client.orderNumber}
                    </span>
                  </Td>
                  <Td className="text-soft">{domain.registrar ?? "—"}</Td>
                  <Td>
                    <Badge
                      tone={
                        domain.status === "CONNECTED"
                          ? "positive"
                          : domain.status === "ERROR"
                            ? "critical"
                            : "caution"
                      }
                    >
                      {humanise(domain.status)}
                    </Badge>
                  </Td>
                  <Td>
                    <Badge tone={domain.sslStatus === "ISSUED" ? "positive" : domain.sslStatus === "ERROR" ? "critical" : "caution"}>
                      {humanise(domain.sslStatus)}
                    </Badge>
                  </Td>
                  <Td className="text-soft">{formatDateLong(domain.expiresAt)}</Td>
                  <Td align="right">
                    <DomainControls domainId={domain.id} status={domain.status} sslStatus={domain.sslStatus} registrar={domain.registrar} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </div>
    </>
  );
}
