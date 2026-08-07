"use client";

import { useMemo, useState } from "react";

import { TIMEZONE_OPTIONS, timezoneAbbreviation, type DayAvailability, type SlotState } from "@/lib/availability";
import { cn } from "@/lib/utils";

/**
 * The booking calendar.
 *
 * Built from scratch. Every date-picker library on earth produces the same
 * rounded-corner Material grid, and this is the single most important
 * interaction on the site — the moment a stranger commits time to us.
 *
 * Three rules it follows that stock pickers don't:
 *
 *  1. Unavailable days are shown, greyed, never hidden. Seeing that Tuesday is
 *     full is information; a silently shortened list is a mystery.
 *  2. Each day carries a density mark — one tick per open slot — so the shape
 *     of the month is legible before clicking anything.
 *  3. Times render in the viewer's chosen zone with the studio's own time
 *     alongside, so nobody books 6pm London thinking it's 6pm Sydney.
 */

const WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

type Props = {
  days: DayAvailability[];
  studioTimezone: string;
  timezone: string;
  onTimezoneChange: (timezone: string) => void;
  selected: string | null;
  onSelect: (isoStart: string) => void;
  durationMinutes: number;
};

function monthKey(date: string) {
  return date.slice(0, 7);
}

function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year!, month! - 1, 1)),
  );
}

/** Monday-first column index for a `YYYY-MM-DD` date. */
function mondayIndex(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const jsDay = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
  return (jsDay + 6) % 7;
}

const stateCopy: Record<Exclude<SlotState, "open">, string> = {
  taken: "Booked",
  blocked: "Unavailable",
  "too-soon": "Too soon",
  past: "Passed",
};

export function BookingCalendar({
  days,
  studioTimezone,
  timezone,
  onTimezoneChange,
  selected,
  onSelect,
  durationMinutes,
}: Props) {
  const months = useMemo(() => {
    const grouped = new Map<string, DayAvailability[]>();
    for (const day of days) {
      const key = monthKey(day.date);
      const list = grouped.get(key) ?? [];
      list.push(day);
      grouped.set(key, list);
    }
    return [...grouped.entries()];
  }, [days]);

  const [monthIndex, setMonthIndex] = useState(0);
  const firstOpen = days.find((day) => day.openCount > 0)?.date ?? days[0]?.date ?? null;
  const [activeDate, setActiveDate] = useState<string | null>(firstOpen);

  const currentMonth = months[monthIndex];
  const activeDay = days.find((day) => day.date === activeDate) ?? null;

  const timeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: timezone,
      }),
    [timezone],
  );

  const studioFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: studioTimezone,
      }),
    [studioTimezone],
  );

  const dayHeading = activeDate
    ? new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }).format(new Date(`${activeDate}T12:00:00Z`))
    : "";

  const differentZone = timezone !== studioTimezone;

  if (!currentMonth) {
    return (
      <p className="border border-dashed border-line-strong p-10 text-center text-[0.9375rem] text-soft">
        The diary is closed at the moment. Email us and we'll open a slot.
      </p>
    );
  }

  const [monthName, monthDays] = currentMonth;
  const leadingBlanks = mondayIndex(monthDays[0]!.date);

  return (
    <div className="border border-line-strong">
      {/* Timezone bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-strong px-5 py-4">
        <div className="flex items-baseline gap-3">
          <span className="label">Your timezone</span>
          <div className="relative">
            <select
              value={timezone}
              onChange={(event) => onTimezoneChange(event.target.value)}
              aria-label="Your timezone"
              className="cursor-pointer appearance-none border-b border-line-strong bg-transparent py-1 pr-6 text-[0.875rem] text-ink outline-none transition-colors hover:border-ink focus:border-oxide"
            >
              {TIMEZONE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              {!TIMEZONE_OPTIONS.some((o) => o.value === timezone) ? (
                <option value={timezone}>{timezone.replace(/_/g, " ")}</option>
              ) : null}
            </select>
            <svg
              viewBox="0 0 12 8"
              className="pointer-events-none absolute right-0 top-[11px] h-2 w-3 text-faint"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden
            >
              <path d="M1 1.5 6 6.5 11 1.5" />
            </svg>
          </div>
        </div>

        <p className="text-[0.75rem] text-faint">
          {differentZone
            ? `Studio time is ${timezoneAbbreviation(studioTimezone)} · times below are ${timezoneAbbreviation(timezone)}`
            : `All times ${timezoneAbbreviation(timezone)}`}
        </p>
      </div>

      <div className="grid lg:grid-cols-[1.15fr_1fr]">
        {/* ── Month grid ─────────────────────────────────────────────── */}
        <div className="border-b border-line-strong p-5 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between pb-5">
            <p className="font-display text-[1.25rem] tracking-[-0.02em]">{monthLabel(monthName)}</p>
            <div className="flex gap-px">
              <button
                type="button"
                onClick={() => setMonthIndex((i) => Math.max(0, i - 1))}
                disabled={monthIndex === 0}
                aria-label="Previous month"
                className="grid h-8 w-8 place-items-center border border-line-strong transition-colors hover:border-ink disabled:opacity-25 disabled:hover:border-line-strong"
              >
                <svg viewBox="0 0 12 12" className="h-3 w-3 rotate-180" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <path d="M3 1l5 5-5 5" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setMonthIndex((i) => Math.min(months.length - 1, i + 1))}
                disabled={monthIndex >= months.length - 1}
                aria-label="Next month"
                className="grid h-8 w-8 place-items-center border border-line-strong transition-colors hover:border-ink disabled:opacity-25 disabled:hover:border-line-strong"
              >
                <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <path d="M3 1l5 5-5 5" />
                </svg>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-px pb-2">
            {WEEKDAY_LABELS.map((label, index) => (
              <span key={index} className="label text-center text-[0.5625rem]">
                {label}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-px">
            {Array.from({ length: leadingBlanks }).map((_, index) => (
              <span key={`blank-${index}`} />
            ))}

            {monthDays.map((day) => {
              const dayNumber = Number(day.date.slice(8));
              const isActive = day.date === activeDate;
              const hasSlots = day.openCount > 0;

              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => hasSlots && setActiveDate(day.date)}
                  disabled={!hasSlots}
                  aria-pressed={isActive}
                  aria-label={`${dayNumber} — ${hasSlots ? `${day.openCount} slots` : "no availability"}`}
                  className={cn(
                    "group relative flex aspect-square flex-col items-center justify-center gap-1 border transition-[background-color,border-color,color] duration-250",
                    isActive
                      ? "border-ink bg-ink text-paper"
                      : hasSlots
                        ? "border-transparent text-ink hover:border-ink/40 hover:bg-sunken"
                        : "cursor-not-allowed border-transparent text-faint/45",
                  )}
                >
                  <span className="tnum text-[0.8125rem] leading-none">{dayNumber}</span>

                  {/* Density marks — one tick per open slot, capped at four. */}
                  <span className="flex h-1 items-center gap-[2px]" aria-hidden>
                    {hasSlots ? (
                      Array.from({ length: Math.min(day.openCount, 4) }).map((_, index) => (
                        <span
                          key={index}
                          className={cn("h-[3px] w-[3px]", isActive ? "bg-paper/70" : "bg-oxide")}
                        />
                      ))
                    ) : (
                      <span className="h-px w-2 bg-faint/30" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-5 text-[0.6875rem] text-faint">
            <span className="flex items-center gap-1.5">
              <span className="h-[3px] w-[3px] bg-oxide" /> open
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-px w-2 bg-faint/40" /> full or closed
            </span>
            <span>Weekdays 18:00–20:00 · Weekends 10:00–21:00, studio time</span>
          </p>
        </div>

        {/* ── Slots ──────────────────────────────────────────────────── */}
        <div className="p-5">
          <div className="flex items-baseline justify-between pb-5">
            <p className="font-display text-[1.25rem] tracking-[-0.02em]">{dayHeading || "Pick a date"}</p>
            <span className="label">{durationMinutes} min</span>
          </div>

          {!activeDay || activeDay.slots.length === 0 ? (
            <p className="border border-dashed border-line-strong px-5 py-10 text-center text-[0.875rem] text-faint">
              Nothing on this day. Try another — the marks under each date show where we're free.
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-2">
              {activeDay.slots.map((slot) => {
                const isSelected = selected === slot.start;
                const open = slot.state === "open";
                const start = new Date(slot.start);

                return (
                  <li key={slot.start}>
                    <button
                      type="button"
                      onClick={() => open && onSelect(slot.start)}
                      disabled={!open}
                      aria-pressed={isSelected}
                      className={cn(
                        "group flex w-full flex-col items-start gap-1 border px-3 py-3 text-left transition-[background-color,border-color,color] duration-250",
                        isSelected
                          ? "border-oxide bg-oxide text-white"
                          : open
                            ? "border-line-strong hover:border-ink hover:bg-sunken"
                            : "cursor-not-allowed border-line text-faint/50",
                      )}
                    >
                      <span
                        className={cn(
                          "tnum text-[0.9375rem] leading-none",
                          !open && "line-through decoration-faint/40",
                        )}
                      >
                        {timeFormatter.format(start)}
                      </span>
                      <span
                        className={cn(
                          "text-[0.625rem] uppercase tracking-[0.1em]",
                          isSelected ? "text-white/70" : "text-faint",
                        )}
                      >
                        {slot.state === "open"
                          ? differentZone
                            ? `${studioFormatter.format(start)} studio`
                            : "Available"
                          : stateCopy[slot.state]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {selected ? (
            <p className="mt-5 border-l-2 border-oxide bg-oxide-wash px-4 py-3 text-[0.8125rem] leading-relaxed text-ink">
              Holding{" "}
              <strong className="font-medium">
                {new Intl.DateTimeFormat("en-GB", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                  timeZone: timezone,
                }).format(new Date(selected))}
              </strong>{" "}
              in your local time. We'll confirm by email, and you can move it yourself later.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
