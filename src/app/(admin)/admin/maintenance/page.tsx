import { AdminHeader } from "@/components/admin/shell";
import { ChangeTriage } from "@/components/admin/change-triage";
import { Stat } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/utils";
import { getAdminChangeRequests, getChangeTypes } from "@/server/admin-queries";

export default async function AdminMaintenancePage() {
  const [requests, catalogue] = await Promise.all([getAdminChangeRequests(), getChangeTypes()]);

  const open = requests.filter((r) => !["COMPLETED", "DECLINED"].includes(r.status));
  const billable = requests.filter((r) => r.billable);
  const billableValue = billable.reduce((total, r) => total + (r.quotedPence ?? 0), 0);
  const freeThisYear = requests.filter(
    (r) => !r.billable && r.periodYear === new Date().getUTCFullYear(),
  ).length;

  return (
    <>
      <AdminHeader
        title="Changes"
        lede="Every request from a hosting client. Decide whether it falls inside the free minor-changes allowance or needs a quote — the client is only told once you have."
      />

      <div className="px-6 py-8 lg:px-8">
        <section className="grid gap-x-8 gap-y-6 pb-12 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Open requests" value={String(open.length)} note="Awaiting triage or work" tone={open.length ? "oxide" : "neutral"} />
          <Stat label="Billable work" value={String(billable.length)} note="Quoted, all time" />
          <Stat label="Billable value" value={formatMoney(billableValue)} note="Invoiced externally" />
          <Stat label="Free changes this year" value={String(freeThisYear)} note="Absorbed under hosting" tone="positive" />
        </section>

        <ChangeTriage
          requests={requests.map((request) => ({
            id: request.id,
            reference: request.reference,
            title: request.title,
            description: request.description,
            status: request.status,
            billable: request.billable,
            quotedPence: request.quotedPence,
            hoursSpent: request.hoursSpent,
            requestedAt: request.requestedAt.toISOString(),
            changeTypeId: request.changeTypeId,
            client: {
              id: request.client.id,
              businessName: request.client.businessName,
              orderNumber: request.client.orderNumber,
            },
            invoiceUrl: request.invoice?.externalUrl ?? null,
          }))}
          catalogue={catalogue
            .filter((type) => type.active)
            .map((type) => ({
              id: type.id,
              name: type.name,
              pricePence: type.pricePence,
              estimatedHours: type.estimatedHours,
            }))}
        />
      </div>
    </>
  );
}
