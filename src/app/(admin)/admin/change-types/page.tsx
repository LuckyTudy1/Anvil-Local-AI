import { AdminHeader } from "@/components/admin/shell";
import { ChangeCatalogue } from "@/components/admin/change-catalogue";
import { Panel } from "@/components/ui/primitives";
import { INCLUDED_MAINTENANCE } from "@/lib/pricing";
import { getChangeTypes } from "@/server/admin-queries";

/**
 * The rate card.
 *
 * Defining a change type here does two things: it gives the studio a
 * consistent price for repeat work, and it pre-fills the quote when a client's
 * request is triaged as billable. Nothing here is ever charged automatically —
 * a price is a starting point for a conversation, not a transaction.
 */
export default async function AdminChangeTypesPage() {
  const types = await getChangeTypes();

  return (
    <>
      <AdminHeader
        title="Change catalogue"
        lede="Standard prices for billable work. These pre-fill quotes during triage so the same job doesn't cost two clients different amounts by accident."
      />

      <div className="px-6 py-8 lg:px-8">
        <Panel tone="sunken" className="border-l-2 border-l-positive p-5">
          <p className="label pb-3 text-positive">Free for every hosting client — never in this list</p>
          <ul className="flex flex-wrap gap-x-6 gap-y-1.5">
            {INCLUDED_MAINTENANCE.map((item) => (
              <li key={item} className="text-[0.8125rem] text-soft">
                {item}
              </li>
            ))}
          </ul>
        </Panel>

        <div className="pt-10">
          <ChangeCatalogue
            types={types.map((type) => ({
              id: type.id,
              name: type.name,
              description: type.description,
              category: type.category,
              pricePence: type.pricePence,
              estimatedHours: type.estimatedHours,
              active: type.active,
            }))}
          />
        </div>
      </div>
    </>
  );
}
