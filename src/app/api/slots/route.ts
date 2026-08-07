import { NextResponse } from "next/server";

import { BOOKING_HORIZON_DAYS } from "@/lib/availability";
import { loadCalendar } from "@/server/booking-queries";
import type { AppointmentType } from "@prisma/client";

const VALID_TYPES: AppointmentType[] = ["DISCOVERY", "PREVIEW", "FINAL_REVIEW"];

/**
 * Live availability.
 *
 * The booking page ships the full window in its initial payload, so this exists
 * for two cases: the portal's reschedule dialog, and a re-check before submit
 * when a client has left the form open for an hour.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const typeParam = (searchParams.get("type") ?? "DISCOVERY").toUpperCase() as AppointmentType;
  if (!VALID_TYPES.includes(typeParam)) {
    return NextResponse.json({ error: "Unknown appointment type." }, { status: 400 });
  }

  const days = Math.min(Number(searchParams.get("days") ?? BOOKING_HORIZON_DAYS), BOOKING_HORIZON_DAYS);

  try {
    const calendar = await loadCalendar({ type: typeParam, days: Number.isFinite(days) ? days : 60 });
    return NextResponse.json(calendar, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[slots] failed:", error);
    return NextResponse.json({ error: "Availability is briefly unavailable." }, { status: 503 });
  }
}

export const dynamic = "force-dynamic";
