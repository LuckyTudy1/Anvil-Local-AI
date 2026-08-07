import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { Badge, EmptyState, Panel } from "@/components/ui/primitives";
import { db } from "@/lib/db";
import { STUDIO_TIMEZONE, calendarDateIn } from "@/lib/availability";
import { isGoogleConfigured } from "@/lib/google/auth";
import { formatDateLong, formatTime, humanise } from "@/lib/utils";
import { loadCalendar } from "@/server/booking-queries";

/**
 * The diary.
 *
 * Booked calls grouped by day, alongside the availability the public booking
 * page is currently offering — so the studio can see at a glance both what is
 * committed and what is still open.
 */
export default async function AdminCalendarPage() {
  const now = new Date();

  const [appointments, calendar] = await Promise.all([
    db.appointment.findMany({
      where: { startsAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
      orderBy: { startsAt: "asc" },
      include: { client: { select: { id: true, businessName: true, orderNumber: true, contactName: true, phone: true } } },
    }),
    loadCalendar({ type: "DISCOVERY", days: 21 }),
  ]);

  const byDay = new Map<string, typeof appointments>();
  for (const appointment of appointments) {
    const key = calendarDateIn(appointment.startsAt, STUDIO_TIMEZONE);
    byDay.set(key, [...(byDay.get(key) ?? []), appointment]);
  }

  const openSlots = calendar.days.reduce((total, day) => total + day.openCount, 0);

  return (
    <>
      <AdminHeader
        title="Diary"
        lede={`All studio time in ${STUDIO_TIMEZONE.replace(/_/g, " ")}. ${openSlots} slots open across the next three weeks.`}
        meta={
          !isGoogleConfigured() ? (
            <p className="text-[0.75rem] text-caution">
              Google Calendar isn't configured — appointments live here only. Set the service
              account variables to sync them to a real diary.
            </p>
          ) : null
        }
      />

      <div className="grid gap-12 px-6 py-8 lg:grid-cols-[1.4fr_1fr] lg:gap-16 lg:px-8">
        <section>
          <h2 className="label pb-5">Booked</h2>
          {byDay.size === 0 ? (
            <EmptyState title="Nothing booked" body="No appointments in the last week or ahead." />
          ) : (
            <div className="grid gap-8">
              {[...byDay.entries()].map(([date, items]) => (
                <div key={date}>
                  <p className="border-b border-line-strong pb-2 font-display text-[1.125rem] tracking-[-0.02em]">
                    {formatDateLong(`${date}T12:00:00Z`, "UTC")}
                  </p>
                  <ul>
                    {items.map((appointment) => (
                      <li key={appointment.id} className="flex flex-wrap items-center gap-4 border-b border-line py-3">
                        <span className="tnum w-14 shrink-0 text-[0.875rem] text-ink">
                          {formatTime(appointment.startsAt, STUDIO_TIMEZONE)}
                        </span>
                        <Link
                          href={`/admin/clients/${appointment.clientId}`}
                          className="link-wipe min-w-0 flex-1 truncate text-[0.875rem] text-ink"
                        >
                          {appointment.client.businessName}
                        </Link>
                        <span className="hidden text-[0.75rem] text-faint sm:block">
                          {appointment.client.contactName} · {appointment.client.phone}
                        </span>
                        <Badge tone={appointment.type === "FINAL_REVIEW" ? "oxide" : "neutral"}>
                          {humanise(appointment.type)}
                        </Badge>
                        <Badge
                          tone={
                            appointment.status === "CANCELLED"
                              ? "critical"
                              : appointment.status === "COMPLETED"
                                ? "neutral"
                                : "moss"
                          }
                        >
                          {humanise(appointment.status)}
                        </Badge>
                        {appointment.timezone !== STUDIO_TIMEZONE ? (
                          <span className="text-[0.6875rem] text-faint">
                            their {formatTime(appointment.startsAt, appointment.timezone)}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="label pb-5">Open for booking · next 21 days</h2>
          <ul className="border-t border-line">
            {calendar.days
              .filter((day) => day.slots.length > 0)
              .map((day) => (
                <li key={day.date} className="flex items-center gap-4 border-b border-line py-2.5">
                  <span className="w-32 shrink-0 text-[0.8125rem] text-soft">
                    {formatDateLong(`${day.date}T12:00:00Z`, "UTC").replace(/,\s\d{4}$/, "")}
                  </span>
                  <span className="flex flex-1 flex-wrap gap-1">
                    {day.slots.map((slot) => (
                      <span
                        key={slot.start}
                        title={`${formatTime(slot.start, STUDIO_TIMEZONE)} — ${slot.state}`}
                        className={`h-2 w-2 ${
                          slot.state === "open"
                            ? "bg-oxide"
                            : slot.state === "taken"
                              ? "bg-ink/40"
                              : "bg-line-strong"
                        }`}
                      />
                    ))}
                  </span>
                  <span className="tnum w-8 shrink-0 text-right text-[0.75rem] text-faint">
                    {day.openCount}
                  </span>
                </li>
              ))}
          </ul>

          <Panel tone="sunken" className="mt-6 p-4">
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-faint">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 bg-oxide" /> open</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 bg-ink/40" /> booked</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 bg-line-strong" /> closed</span>
            </p>
            <p className="pt-3 text-[0.75rem] text-soft">
              Published hours: weekdays 18:00–20:00, weekends 10:00–21:00.{" "}
              <Link href="/admin/availability" className="text-oxide underline underline-offset-2">
                Change them
              </Link>
              .
            </p>
          </Panel>
        </section>
      </div>
    </>
  );
}
