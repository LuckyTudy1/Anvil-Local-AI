import "server-only";

import {
  BOOKING_HORIZON_DAYS,
  DEFAULT_AVAILABILITY,
  STUDIO_TIMEZONE,
  buildDayAvailability,
  buildRangeAvailability,
  type AvailabilityWindow,
  type BusyInterval,
} from "@/lib/availability";
import { db, tryQuery } from "@/lib/db";
import { fetchBusyIntervals } from "@/lib/google/calendar";
import { formatDateLong, formatTime } from "@/lib/utils";
import type { AppointmentType } from "@prisma/client";

/**
 * Everything the booking calendar needs, assembled from three sources of
 * truth that must all agree before a slot is offered:
 *
 *   1. the studio's published windows (database, seeded with the defaults),
 *   2. appointments already in our own database,
 *   3. whatever else is in the studio's Google Calendar.
 *
 * Source 2 is authoritative — it is the one we can transact against. Sources 1
 * and 3 are advisory and degrade to sensible defaults when unreachable, so a
 * Google outage narrows availability rather than breaking booking entirely.
 */

export async function loadAvailabilityWindows(): Promise<AvailabilityWindow[]> {
  const rules = await tryQuery(
    () => db.availabilityRule.findMany({ where: { active: true } }),
    [],
  );

  if (!rules.length) return DEFAULT_AVAILABILITY;

  return rules.map((rule) => ({
    dayOfWeek: rule.dayOfWeek,
    startMinute: rule.startMinute,
    endMinute: rule.endMinute,
  }));
}

export async function loadBusyIntervals(from: Date, to: Date): Promise<BusyInterval[]> {
  const appointments = await tryQuery(
    () =>
      db.appointment.findMany({
        where: {
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
          startsAt: { gte: from, lte: to },
        },
        select: { startsAt: true, endsAt: true },
      }),
    [],
  );

  // Google is additive and optional — never let it fail the request.
  let external: BusyInterval[] = [];
  try {
    external = await fetchBusyIntervals(from, to);
  } catch (error) {
    console.error("[booking] free/busy lookup failed:", error);
  }

  return [...appointments, ...external];
}

export async function loadBlocks(from: Date, to: Date): Promise<BusyInterval[]> {
  return tryQuery(
    () =>
      db.availabilityBlock.findMany({
        where: { startsAt: { lte: to }, endsAt: { gte: from } },
        select: { startsAt: true, endsAt: true },
      }),
    [],
  );
}

export type CalendarPayload = Awaited<ReturnType<typeof loadCalendar>>;

export async function loadCalendar({
  type,
  from = new Date(),
  days = BOOKING_HORIZON_DAYS,
}: {
  type: AppointmentType;
  from?: Date;
  days?: number;
}) {
  const to = new Date(from.getTime() + days * 86_400_000);

  const [windows, busy, blocks] = await Promise.all([
    loadAvailabilityWindows(),
    loadBusyIntervals(from, to),
    loadBlocks(from, to),
  ]);

  const availability = buildRangeAvailability({
    from,
    days,
    type,
    windows,
    busy,
    blocks,
  });

  return {
    studioTimezone: STUDIO_TIMEZONE,
    days: availability,
    generatedAt: new Date().toISOString(),
  };
}

/** Single day — used by the API route when the client pages forward. */
export async function loadDay({ type, date }: { type: AppointmentType; date: string }) {
  const from = new Date(`${date}T00:00:00Z`);
  const to = new Date(from.getTime() + 2 * 86_400_000);

  const [windows, busy, blocks] = await Promise.all([
    loadAvailabilityWindows(),
    loadBusyIntervals(new Date(from.getTime() - 86_400_000), to),
    loadBlocks(from, to),
  ]);

  return buildDayAvailability({ date, type, windows, busy, blocks });
}

/**
 * The next open slot, phrased for the masthead. Deliberately vague on failure —
 * "evenings and weekends" is true even when the database is unreachable.
 */
export async function nextAvailableSlotLabel(): Promise<string | null> {
  try {
    const calendar = await loadCalendar({ type: "DISCOVERY", days: 21 });
    for (const day of calendar.days) {
      const open = day.slots.find((slot) => slot.state === "open");
      if (open) {
        const start = new Date(open.start);
        return `${formatDateLong(start, STUDIO_TIMEZONE)} · ${formatTime(start, STUDIO_TIMEZONE)}`;
      }
    }
    return null;
  } catch (error) {
    console.error("[booking] next slot lookup failed:", error);
    return null;
  }
}
