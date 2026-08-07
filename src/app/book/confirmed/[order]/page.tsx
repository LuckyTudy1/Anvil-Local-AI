import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { HaldenLogo } from "@/components/brand/logo";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { DetailList } from "@/components/ui/primitives";
import { db, isDatabaseConfigured } from "@/lib/db";
import { PROCESS } from "@/content/site";
import { formatDateLong, formatTime, humanise } from "@/lib/utils";
import { normaliseOrderNumber } from "@/lib/references";

export const metadata: Metadata = {
  title: "You're booked in",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function ConfirmedPage({ params }: { params: Promise<{ order: string }> }) {
  const { order } = await params;
  const orderNumber = normaliseOrderNumber(decodeURIComponent(order));

  if (!isDatabaseConfigured()) notFound();

  const client = await db.client.findUnique({
    where: { orderNumber },
    include: {
      appointments: { where: { status: { in: ["SCHEDULED", "RESCHEDULED"] } }, orderBy: { startsAt: "asc" }, take: 1 },
    },
  });

  if (!client) notFound();

  const appointment = client.appointments[0];

  return (
    <div className="min-h-svh">
      <header className="border-b border-line">
        <div className="frame flex h-[72px] items-center">
          <Link href="/" aria-label="Halden — home">
            <HaldenLogo className="h-[22px]" />
          </Link>
        </div>
      </header>

      <main id="main" className="frame-narrow pb-32 pt-16 lg:pt-24">
        <p className="label flex items-center gap-3 pb-6">
          <span className="inline-block h-px w-8 bg-oxide" />
          Booked
        </p>

        <h1 className="text-display max-w-[16ch]">
          That's in the diary,
          <br />
          {client.contactName.split(" ")[0]}.
        </h1>

        <p className="max-w-[56ch] pt-8 text-lede text-soft pretty">
          A confirmation is on its way to {client.email}. We've read your brief already — properly,
          not skimmed — and we'll come to the call having thought about {client.businessName}.
        </p>

        {/* The order number, given the prominence it deserves — it is the key
            to the portal and the thing to quote on the phone. */}
        <div className="mt-12 border border-line-strong bg-raised">
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line-strong p-6 lg:p-8">
            <div>
              <p className="label pb-3">Your order number</p>
              <p className="tnum font-display text-[clamp(2rem,1.5rem+2vw,3rem)] leading-none tracking-[-0.03em]">
                {client.orderNumber}
              </p>
            </div>
            <p className="max-w-[28ch] text-[0.8125rem] leading-relaxed text-faint">
              Keep this. It signs you into your portal and identifies your project on everything we
              send you.
            </p>
          </div>

          <div className="p-6 lg:p-8">
            <DetailList
              items={[
                { label: "Business", value: client.businessName },
                { label: "Contact", value: `${client.contactName} · ${client.email}` },
                {
                  label: "Discovery call",
                  value: appointment
                    ? `${formatDateLong(appointment.startsAt, appointment.timezone)} at ${formatTime(appointment.startsAt, appointment.timezone)} (${appointment.timezone.replace(/_/g, " ")})`
                    : "To be confirmed",
                },
                { label: "Duration", value: "45 minutes" },
                { label: "Reference", value: appointment?.reference ?? "—" },
                { label: "Status", value: humanise(client.status) },
                {
                  label: "Payable now",
                  value: <span className="text-positive">£0.00 — and nothing until the final review</span>,
                },
              ]}
            />
          </div>
        </div>

        {/* What happens next */}
        <section className="pt-20">
          <h2 className="text-title pb-10">What happens next.</h2>
          <ol className="border-t border-line">
            {PROCESS.slice(1, 5).map((stage) => (
              <li key={stage.index} className="grid gap-3 border-b border-line py-7 lg:grid-cols-12 lg:gap-8">
                <div className="flex items-baseline gap-4 lg:col-span-4">
                  <span className="index-marker pt-1">{stage.index}</span>
                  <div>
                    <p className="font-display text-heading leading-none">{stage.name}</p>
                    <p className="label pt-2">{stage.duration}</p>
                  </div>
                </div>
                <p className="text-[0.9375rem] leading-relaxed text-soft lg:col-span-5">{stage.summary}</p>
                <p className="text-[0.8125rem] text-positive lg:col-span-3">{stage.commercial}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className="flex flex-wrap items-center gap-4 pt-14">
          <ButtonLink href="/sign-in" size="lg">
            Open your portal
            <Arrow />
          </ButtonLink>
          <ButtonLink href="/" variant="secondary" size="lg">
            Back to the site
          </ButtonLink>
        </div>

        <p className="pt-10 text-[0.8125rem] leading-relaxed text-faint">
          Need to change the time? You can move it yourself from the portal up to 12 hours before,
          or just reply to the confirmation email — it reaches a person.
        </p>
      </main>
    </div>
  );
}
