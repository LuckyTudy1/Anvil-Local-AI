import { AdminHeader } from "@/components/admin/shell";
import { AvailabilityEditor } from "@/components/admin/availability-editor";
import { db } from "@/lib/db";
import { DEFAULT_AVAILABILITY, STUDIO_TIMEZONE } from "@/lib/availability";

/**
 * Published hours and blackouts.
 *
 * Whatever is set here is exactly what the public booking calendar offers —
 * there is no second list to keep in step. Blocking a week closes it to
 * booking immediately.
 */
export default async function AdminAvailabilityPage() {
  const [rules, blocks] = await Promise.all([
    db.availabilityRule.findMany({ where: { active: true }, orderBy: { dayOfWeek: "asc" } }),
    db.availabilityBlock.findMany({ orderBy: { startsAt: "asc" } }),
  ]);

  const effective = rules.length
    ? rules.map((r) => ({ dayOfWeek: r.dayOfWeek, startMinute: r.startMinute, endMinute: r.endMinute }))
    : DEFAULT_AVAILABILITY;

  return (
    <>
      <AdminHeader
        title="Availability"
        lede={`What the public booking calendar offers, in ${STUDIO_TIMEZONE.replace(/_/g, " ")}. Changes take effect immediately — existing appointments are never moved.`}
      />

      <div className="px-6 py-8 lg:px-8">
        <AvailabilityEditor
          rules={effective}
          usingDefaults={rules.length === 0}
          blocks={blocks.map((block) => ({
            id: block.id,
            startsAt: block.startsAt.toISOString(),
            endsAt: block.endsAt.toISOString(),
            reason: block.reason,
          }))}
        />
      </div>
    </>
  );
}
