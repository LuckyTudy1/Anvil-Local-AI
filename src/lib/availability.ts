import { TZDate } from "@date-fns/tz";
import type { AppointmentType } from "@prisma/client";

/**
 * Slot generation.
 *
 * The studio publishes its availability in *studio* wall-clock time. A client
 * in Perth books what they see in Perth time. The only way to keep both honest
 * is to build every slot as a wall-clock time in the studio's zone, convert it
 * to a UTC instant once, and let the UI re-render that instant in whichever
 * zone the viewer is in. UTC is the single source of truth; zones are a
 * presentation concern.
 */

export const STUDIO_TIMEZONE = process.env.STUDIO_TIMEZONE ?? "Europe/London";

/** Minutes of client-facing call time per appointment stage. */
export const APPOINTMENT_DURATIONS: Record<AppointmentType, number> = {
  DISCOVERY: 45,
  PREVIEW: 45,
  FINAL_REVIEW: 30,
};

/** Write-up time after each call. Slots are pitched at duration + buffer. */
export const SLOT_BUFFER_MINUTES = 15;

/** Nothing can be booked inside this window — the studio needs to prepare. */
export const MIN_LEAD_HOURS = 12;

/** How far ahead the calendar opens. */
export const BOOKING_HORIZON_DAYS = 60;

export type AvailabilityWindow = {
  /** 0 = Sunday … 6 = Saturday */
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
};

/**
 * Published hours: weekday evenings, and generous weekends.
 * 18:00–20:00 Mon–Fri · 10:00–21:00 Sat–Sun (studio time).
 */
export const DEFAULT_AVAILABILITY: AvailabilityWindow[] = [
  { dayOfWeek: 0, startMinute: 10 * 60, endMinute: 21 * 60 },
  { dayOfWeek: 1, startMinute: 18 * 60, endMinute: 20 * 60 },
  { dayOfWeek: 2, startMinute: 18 * 60, endMinute: 20 * 60 },
  { dayOfWeek: 3, startMinute: 18 * 60, endMinute: 20 * 60 },
  { dayOfWeek: 4, startMinute: 18 * 60, endMinute: 20 * 60 },
  { dayOfWeek: 5, startMinute: 18 * 60, endMinute: 20 * 60 },
  { dayOfWeek: 6, startMinute: 10 * 60, endMinute: 21 * 60 },
];

export type BusyInterval = { startsAt: Date; endsAt: Date };

export type SlotState = "open" | "taken" | "blocked" | "too-soon" | "past";

export type Slot = {
  /** ISO instant — the canonical identity of a slot. */
  start: string;
  end: string;
  state: SlotState;
};

export type DayAvailability = {
  /** Calendar date in studio time, `YYYY-MM-DD`. */
  date: string;
  weekday: number;
  slots: Slot[];
  openCount: number;
};

/** `YYYY-MM-DD` in a given zone, without dragging in a date library. */
export function calendarDateIn(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function parseCalendarDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) throw new Error(`Invalid calendar date: ${date}`);
  return { year, month, day };
}

/** Build the UTC instant for a wall-clock time on a studio calendar date. */
export function studioInstant(date: string, minuteOfDay: number, timeZone = STUDIO_TIMEZONE) {
  const { year, month, day } = parseCalendarDate(date);
  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;
  // TZDate resolves the wall-clock time within the zone, honouring DST.
  const zoned = new TZDate(year, month - 1, day, hours, minutes, 0, 0, timeZone);
  return new Date(zoned.getTime());
}

function weekdayOf(date: string, timeZone = STUDIO_TIMEZONE) {
  const { year, month, day } = parseCalendarDate(date);
  return new TZDate(year, month - 1, day, 12, 0, 0, 0, timeZone).getDay();
}

function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) {
  return aStart < bEnd && bStart < aEnd;
}

export type BuildSlotsOptions = {
  date: string;
  type: AppointmentType;
  windows?: AvailabilityWindow[];
  busy?: BusyInterval[];
  blocks?: BusyInterval[];
  now?: Date;
  timeZone?: string;
};

/**
 * Every slot for one studio calendar date, each carrying *why* it is
 * unavailable. The UI greys out rather than hides, so the client can see the
 * shape of the week instead of a mysteriously short list.
 */
export function buildDayAvailability({
  date,
  type,
  windows = DEFAULT_AVAILABILITY,
  busy = [],
  blocks = [],
  now = new Date(),
  timeZone = STUDIO_TIMEZONE,
}: BuildSlotsOptions): DayAvailability {
  const weekday = weekdayOf(date, timeZone);
  const duration = APPOINTMENT_DURATIONS[type];
  const pitch = duration + SLOT_BUFFER_MINUTES;
  const leadCutoff = new Date(now.getTime() + MIN_LEAD_HOURS * 3_600_000);

  const slots: Slot[] = [];

  for (const window of windows.filter((w) => w.dayOfWeek === weekday)) {
    for (let minute = window.startMinute; minute + duration <= window.endMinute; minute += pitch) {
      const start = studioInstant(date, minute, timeZone);
      const end = new Date(start.getTime() + duration * 60_000);

      let state: SlotState = "open";
      if (end <= now) {
        state = "past";
      } else if (start < leadCutoff) {
        state = "too-soon";
      } else if (blocks.some((b) => overlaps(start, end, b.startsAt, b.endsAt))) {
        state = "blocked";
      } else if (
        // A slot is taken if the *buffered* call collides with existing work,
        // so back-to-back bookings can never eat the write-up window.
        busy.some((b) =>
          overlaps(start, new Date(end.getTime() + SLOT_BUFFER_MINUTES * 60_000), b.startsAt, b.endsAt),
        )
      ) {
        state = "taken";
      }

      slots.push({ start: start.toISOString(), end: end.toISOString(), state });
    }
  }

  slots.sort((a, b) => a.start.localeCompare(b.start));

  return {
    date,
    weekday,
    slots,
    openCount: slots.filter((s) => s.state === "open").length,
  };
}

/** A contiguous run of calendar dates in studio time, starting from `from`. */
export function calendarRange(from: Date, days: number, timeZone = STUDIO_TIMEZONE) {
  const dates: string[] = [];
  for (let i = 0; i < days; i += 1) {
    dates.push(calendarDateIn(new Date(from.getTime() + i * 86_400_000), timeZone));
  }
  return dates;
}

export function buildRangeAvailability(
  options: Omit<BuildSlotsOptions, "date"> & { from: Date; days: number },
) {
  const { from, days, timeZone = STUDIO_TIMEZONE, ...rest } = options;
  return calendarRange(from, days, timeZone).map((date) =>
    buildDayAvailability({ ...rest, date, timeZone }),
  );
}

/**
 * Final server-side gate before writing an appointment. The client UI can be
 * stale, raced, or tampered with — this is the check that actually counts.
 */
export function validateSlot({
  start,
  type,
  windows = DEFAULT_AVAILABILITY,
  busy = [],
  blocks = [],
  now = new Date(),
  timeZone = STUDIO_TIMEZONE,
}: {
  start: Date;
  type: AppointmentType;
  windows?: AvailabilityWindow[];
  busy?: BusyInterval[];
  blocks?: BusyInterval[];
  now?: Date;
  timeZone?: string;
}): { ok: true } | { ok: false; reason: string } {
  if (Number.isNaN(start.getTime())) return { ok: false, reason: "That is not a valid time." };

  const horizon = new Date(now.getTime() + BOOKING_HORIZON_DAYS * 86_400_000);
  if (start > horizon) {
    return { ok: false, reason: `We only open the diary ${BOOKING_HORIZON_DAYS} days ahead.` };
  }

  const date = calendarDateIn(start, timeZone);
  const day = buildDayAvailability({ date, type, windows, busy, blocks, now, timeZone });
  const match = day.slots.find((slot) => slot.start === start.toISOString());

  if (!match) return { ok: false, reason: "That time isn't one of our published slots." };

  switch (match.state) {
    case "open":
      return { ok: true };
    case "taken":
      return { ok: false, reason: "Someone booked that slot a moment ago. Please pick another." };
    case "blocked":
      return { ok: false, reason: "The studio is unavailable at that time." };
    case "too-soon":
      return { ok: false, reason: `We need at least ${MIN_LEAD_HOURS} hours' notice.` };
    case "past":
      return { ok: false, reason: "That time has already passed." };
  }
}

/** Zones offered in the booking UI, ordered by how often we actually see them. */
export const TIMEZONE_OPTIONS = [
  { value: "Europe/London", label: "London — GMT/BST" },
  { value: "Europe/Dublin", label: "Dublin — GMT/IST" },
  { value: "Europe/Paris", label: "Paris, Berlin, Madrid — CET" },
  { value: "Europe/Lisbon", label: "Lisbon — WET" },
  { value: "America/New_York", label: "New York, Toronto — ET" },
  { value: "America/Chicago", label: "Chicago — CT" },
  { value: "America/Denver", label: "Denver — MT" },
  { value: "America/Los_Angeles", label: "Los Angeles, Vancouver — PT" },
  { value: "Asia/Dubai", label: "Dubai — GST" },
  { value: "Asia/Kolkata", label: "Mumbai, Bengaluru — IST" },
  { value: "Asia/Singapore", label: "Singapore, Hong Kong — SGT" },
  { value: "Asia/Tokyo", label: "Tokyo — JST" },
  { value: "Australia/Perth", label: "Perth — AWST" },
  { value: "Australia/Sydney", label: "Sydney, Melbourne — AEST/AEDT" },
  { value: "Pacific/Auckland", label: "Auckland — NZST/NZDT" },
] as const;

export function isSupportedTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** e.g. "GMT+1" — shown beside the picker so nobody books the wrong evening. */
export function timezoneAbbreviation(timeZone: string, at = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      timeZoneName: "shortOffset",
    }).formatToParts(at);
    return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}
