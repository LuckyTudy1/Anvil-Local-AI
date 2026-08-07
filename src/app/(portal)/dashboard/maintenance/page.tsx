import { ChangeRequests } from "@/components/portal/change-requests";
import { PortalHeader } from "@/components/portal/shell";
import { requireClient } from "@/lib/auth";
import { getPortalChangeRequests } from "@/server/portal-queries";

export default async function MaintenancePage() {
  const session = await requireClient();
  const changes = await getPortalChangeRequests(session.clientId);

  return (
    <>
      <PortalHeader
        index="06"
        title="Changes"
        lede="Small changes are free for as long as you host with us — we don't count them. Anything bigger gets a fixed quote before a line of work is done."
      />
      <div className="px-6 py-10 lg:px-10">
        <ChangeRequests
          changes={changes.map((change) => ({
            id: change.id,
            reference: change.reference,
            title: change.title,
            description: change.description,
            tier: change.tier,
            status: change.status,
            quotedPence: change.quotedPence,
            billable: change.billable,
            requestedAt: change.requestedAt.toISOString(),
            completedAt: change.completedAt?.toISOString() ?? null,
            invoiceUrl: change.invoice?.externalUrl ?? null,
          }))}
        />
      </div>
    </>
  );
}
