"use client";

import { useState, useTransition } from "react";

import {
  clearAvailabilityRule,
  deleteAvailabilityBlock,
  saveAvailabilityBlock,
  saveAvailabilityRule,
} from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Panel } from "@/components/ui/primitives";
import { APPOINTMENT_DURATIONS, SLOT_BUFFER_MINUTES } from "@/lib/availability";
import { cn, formatDateLong } from "@/lib/utils";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type Rule = { dayOfWeek: number; startMinute: number; endMinute: number };
type Block = { id: string; startsAt: string; endsAt: string; reason: string | null };

/** How many discovery slots a window actually yields, at the current pitch. */
function slotCount(rule: Rule) {
  const pitch = APPOINTMENT_DURATIONS.DISCOVERY + SLOT_BUFFER_MINUTES;
  let count = 0;
  for (
    let minute = rule.startMinute;
    minute + APPOINTMENT_DURATIONS.DISCOVERY <= rule.endMinute;
    minute += pitch
  ) {
    count += 1;
  }
  return count;
}

const hourLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:00`;

export function AvailabilityEditor({
  rules,
  blocks,
  usingDefaults,
}: {
  rules: Rule[];
  blocks: Block[];
  usingDefaults: boolean;
}) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: (fd: FormData) => Promise<{ ok: boolean; message?: string }>) => (formData: FormData) => {
    startTransition(async () => {
      const result = await action(formData);
      setMessage({ ok: result.ok, text: result.message ?? "" });
    });
  };

  const byDay = (day: number) => rules.find((rule) => rule.dayOfWeek === day);
  const weeklySlots = rules.reduce((total, rule) => total + slotCount(rule), 0);

  return (
    <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-5">
          <h2 className="label">Weekly hours</h2>
          <span className="text-[0.75rem] text-faint">
            {weeklySlots} bookable slots a week ·{" "}
            {APPOINTMENT_DURATIONS.DISCOVERY}min calls + {SLOT_BUFFER_MINUTES}min write-up
          </span>
        </div>

        {usingDefaults ? (
          <p className="mb-5 border-l-2 border-moss bg-moss-wash px-4 py-3 text-[0.8125rem] text-ink">
            No rules saved yet, so the built-in defaults are live: weekdays 18:00–20:00, weekends
            10:00–21:00. Saving any day writes the full set.
          </p>
        ) : null}

        {message ? (
          <p
            className={cn(
              "mb-5 border-l-2 px-4 py-3 text-[0.8125rem]",
              message.ok ? "border-positive bg-positive-wash text-ink" : "border-critical bg-critical-wash text-critical",
            )}
          >
            {message.text}
          </p>
        ) : null}

        <ul className="border-t border-line">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => {
            const rule = byDay(day);
            return (
              <li key={day} className="border-b border-line py-4">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="w-24 shrink-0 text-[0.875rem] text-ink">{DAYS[day]}</span>

                  <form action={run(saveAvailabilityRule)} className="flex flex-wrap items-center gap-3">
                    <input type="hidden" name="dayOfWeek" value={day} />
                    <label className="flex items-center gap-2">
                      <span className="label text-[0.5625rem]">From</span>
                      <select
                        name="startHour"
                        defaultValue={rule ? Math.floor(rule.startMinute / 60) : 18}
                        className="tnum cursor-pointer border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
                      >
                        {Array.from({ length: 24 }, (_, hour) => (
                          <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="label text-[0.5625rem]">To</span>
                      <select
                        name="endHour"
                        defaultValue={rule ? Math.ceil(rule.endMinute / 60) : 20}
                        className="tnum cursor-pointer border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
                      >
                        {Array.from({ length: 25 }, (_, hour) => (
                          <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>
                        ))}
                      </select>
                    </label>
                    <Button type="submit" size="sm" variant="secondary" disabled={pending}>
                      Save
                    </Button>
                  </form>

                  {rule ? (
                    <>
                      <Badge tone="positive">
                        {hourLabel(rule.startMinute)}–{hourLabel(rule.endMinute)} · {slotCount(rule)} slots
                      </Badge>
                      <form action={run(clearAvailabilityRule)}>
                        <input type="hidden" name="dayOfWeek" value={day} />
                        <button
                          type="submit"
                          disabled={pending}
                          className="font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-faint transition-colors hover:text-critical"
                        >
                          Close day
                        </button>
                      </form>
                    </>
                  ) : (
                    <Badge>Closed</Badge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="label pb-5">Blackouts</h2>

        <Panel className="p-5">
          <form action={run(saveAvailabilityBlock)} className="grid gap-4">
            <label className="grid gap-1.5">
              <span className="label text-[0.5625rem]">From</span>
              <input
                name="startsAt"
                type="datetime-local"
                required
                className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="label text-[0.5625rem]">To</span>
              <input
                name="endsAt"
                type="datetime-local"
                required
                className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="label text-[0.5625rem]">Reason (internal)</span>
              <input
                name="reason"
                placeholder="Annual leave, conference, deadline week…"
                className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
              />
            </label>
            <Button type="submit" size="sm" disabled={pending}>
              Block this period
            </Button>
          </form>
        </Panel>

        <div className="pt-6">
          {blocks.length === 0 ? (
            <EmptyState title="Nothing blocked" body="The diary is open during your published hours." />
          ) : (
            <ul className="border-t border-line">
              {blocks.map((block) => (
                <li key={block.id} className="flex items-center gap-4 border-b border-line py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.8125rem] text-ink">
                      {formatDateLong(block.startsAt)} → {formatDateLong(block.endsAt)}
                    </span>
                    {block.reason ? (
                      <span className="block pt-0.5 text-[0.75rem] text-faint">{block.reason}</span>
                    ) : null}
                  </span>
                  <form action={run(deleteAvailabilityBlock)}>
                    <input type="hidden" name="id" value={block.id} />
                    <button
                      type="submit"
                      disabled={pending}
                      className="font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-faint transition-colors hover:text-critical"
                    >
                      Remove
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
