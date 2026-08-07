"use client";

import { useEffect, useState, useTransition } from "react";

import { cancelAppointment, rescheduleAppointment } from "@/app/(portal)/dashboard/actions";
import { BookingCalendar } from "@/components/booking/calendar";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Panel } from "@/components/ui/primitives";
import { APPOINTMENT_DURATIONS, type DayAvailability } from "@/lib/availability";
import { formatDateLong, formatRelative, formatTime, humanise } from "@/lib/utils";
import type { AppointmentStatus, AppointmentType } from "@prisma/client";

export type PortalAppointment = {
  id: string;
  reference: string;
  type: AppointmentType;
  status: AppointmentStatus;
  startsAt: string;
  timezone: string;
  outcomeNotes: string | null;
};

const STATUS_TONE = {
  SCHEDULED: "moss",
  RESCHEDULED: "moss",
  COMPLETED: "neutral",
  CANCELLED: "critical",
  NO_SHOW: "caution",
} as const;

/**
 * Appointments, with self-service rescheduling.
 *
 * The reschedule panel loads live availability the moment it opens rather than
 * shipping it with the page — a client who leaves this tab open overnight would
 * otherwise be choosing from yesterday's diary.
 */
export function AppointmentList({ appointments }: { appointments: PortalAppointment[] }) {
  const now = Date.now();
  const upcoming = appointments.filter(
    (item) =>
      new Date(item.startsAt).getTime() > now &&
      (item.status === "SCHEDULED" || item.status === "RESCHEDULED"),
  );
  const history = appointments.filter((item) => !upcoming.includes(item));

  return (
    <div className="grid gap-14">
      <section>
        <h2 className="label pb-5">Upcoming</h2>
        {upcoming.length ? (
          <ul className="grid gap-4">
            {upcoming.map((appointment) => (
              <AppointmentCard key={appointment.id} appointment={appointment} />
            ))}
          </ul>
        ) : (
          <EmptyState
            title="Nothing in the diary"
            body="You have no upcoming appointments. If you're waiting to hear from us, we'll be in touch — otherwise drop us a message."
          />
        )}
      </section>

      {history.length ? (
        <section>
          <h2 className="label pb-5">History</h2>
          <ul className="border-t border-line">
            {history.map((appointment) => (
              <li
                key={appointment.id}
                className="flex flex-wrap items-baseline justify-between gap-4 border-b border-line py-4"
              >
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className="text-[0.9375rem] text-ink">{humanise(appointment.type)}</span>
                  <span className="text-[0.875rem] text-soft">
                    {formatDateLong(appointment.startsAt, appointment.timezone)} ·{" "}
                    {formatTime(appointment.startsAt, appointment.timezone)}
                  </span>
                  <span className="tnum text-[0.75rem] text-faint">{appointment.reference}</span>
                </div>
                <Badge tone={STATUS_TONE[appointment.status]}>{humanise(appointment.status)}</Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function AppointmentCard({ appointment }: { appointment: PortalAppointment }) {
  const [mode, setMode] = useState<"idle" | "reschedule" | "cancel">("idle");
  const [days, setDays] = useState<DayAvailability[] | null>(null);
  const [studioTimezone, setStudioTimezone] = useState("Europe/London");
  const [slot, setSlot] = useState<string | null>(null);
  const [timezone, setTimezone] = useState(appointment.timezone);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (mode !== "reschedule" || days) return;
    let cancelled = false;
    void fetch(`/api/slots?type=${appointment.type}`)
      .then((response) => response.json())
      .then((data: { days: DayAvailability[]; studioTimezone: string }) => {
        if (cancelled) return;
        setDays(data.days);
        setStudioTimezone(data.studioTimezone);
      })
      .catch(() => !cancelled && setFeedback("We couldn't load availability. Please try again."));
    return () => {
      cancelled = true;
    };
  }, [mode, days, appointment.type]);

  const submitReschedule = () => {
    if (!slot) return;
    startTransition(async () => {
      const body = new FormData();
      body.set("appointmentId", appointment.id);
      body.set("slotStart", slot);
      body.set("timezone", timezone);
      const result = await rescheduleAppointment(body);
      setFeedback(result.message ?? null);
      if (result.ok) {
        setMode("idle");
        setDays(null);
        setSlot(null);
      }
    });
  };

  const submitCancel = (formData: FormData) => {
    startTransition(async () => {
      formData.set("appointmentId", appointment.id);
      const result = await cancelAppointment(formData);
      setFeedback(result.message ?? null);
      if (result.ok) setMode("idle");
    });
  };

  return (
    <li>
      <Panel className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="label pb-2">{humanise(appointment.type)}</p>
            <p className="font-display text-[1.5rem] leading-tight tracking-[-0.025em]">
              {formatDateLong(appointment.startsAt, appointment.timezone)}
            </p>
            <p className="tnum pt-1.5 text-[0.9375rem] text-soft">
              {formatTime(appointment.startsAt, appointment.timezone)} ·{" "}
              {appointment.timezone.replace(/_/g, " ")} · {APPOINTMENT_DURATIONS[appointment.type]} min
            </p>
            <p className="tnum pt-3 text-[0.75rem] text-faint">{appointment.reference}</p>
          </div>

          <div className="flex flex-col items-end gap-3">
            <Badge tone="moss">{formatRelative(appointment.startsAt)}</Badge>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setMode(mode === "reschedule" ? "idle" : "reschedule")}
              >
                {mode === "reschedule" ? "Close" : "Reschedule"}
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setMode(mode === "cancel" ? "idle" : "cancel")}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>

        {feedback ? (
          <p className="mt-5 border-l-2 border-moss bg-moss-wash px-4 py-3 text-[0.8125rem] text-ink">
            {feedback}
          </p>
        ) : null}

        {mode === "reschedule" ? (
          <div className="mt-6 border-t border-line pt-6">
            {days ? (
              <>
                <BookingCalendar
                  days={days}
                  studioTimezone={studioTimezone}
                  timezone={timezone}
                  onTimezoneChange={setTimezone}
                  selected={slot}
                  onSelect={setSlot}
                  durationMinutes={APPOINTMENT_DURATIONS[appointment.type]}
                />
                <div className="flex items-center gap-4 pt-5">
                  <Button onClick={submitReschedule} disabled={!slot || pending}>
                    {pending ? "Moving…" : "Confirm new time"}
                  </Button>
                  <span className="text-[0.8125rem] text-faint">
                    Your calendar invitation updates automatically.
                  </span>
                </div>
              </>
            ) : (
              <p className="py-8 text-center text-[0.875rem] text-faint">Loading the diary…</p>
            )}
          </div>
        ) : null}

        {mode === "cancel" ? (
          <form action={submitCancel} className="mt-6 border-t border-line pt-6">
            <label htmlFor={`reason-${appointment.id}`} className="label block pb-3">
              Anything you'd like to tell us? (optional)
            </label>
            <textarea
              id={`reason-${appointment.id}`}
              name="reason"
              rows={2}
              placeholder="Something's come up — I'll rebook next week."
              className="w-full border-0 border-b border-line-strong bg-transparent pb-3 text-[0.9375rem] outline-none focus:border-oxide"
            />
            <div className="flex flex-wrap items-center gap-4 pt-5">
              <Button type="submit" variant="danger" disabled={pending}>
                {pending ? "Cancelling…" : "Cancel this appointment"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setMode("idle")}>
                Keep it
              </Button>
              <span className="text-[0.8125rem] text-faint">
                Nothing is owed either way — you can rebook whenever suits.
              </span>
            </div>
          </form>
        ) : null}
      </Panel>
    </li>
  );
}
