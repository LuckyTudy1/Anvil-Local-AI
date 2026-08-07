import type { Metadata } from "next";
import Link from "next/link";

import { BookingWizard } from "@/components/booking/wizard";
import { HaldenLogo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/site/theme";
import { loadCalendar } from "@/server/booking-queries";

export const metadata: Metadata = {
  title: "Book your discovery call",
  description:
    "Ten minutes on the brief, then a free 45-minute call. We build your whole website before you pay anything.",
  robots: { index: true, follow: true },
};

/** The diary changes constantly — this page is never cached. */
export const dynamic = "force-dynamic";

export default async function BookPage() {
  const calendar = await loadCalendar({ type: "DISCOVERY" });

  return (
    <div className="min-h-svh">
      {/* Deliberately stripped chrome: no nav, no footer links. Once someone
          starts the brief, the only sensible actions are finish it or leave. */}
      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur-xl">
        <div className="frame flex h-[72px] items-center justify-between gap-6">
          <Link href="/" aria-label="Halden — home" className="transition-opacity hover:opacity-70">
            <HaldenLogo className="h-[22px]" />
          </Link>
          <div className="flex items-center gap-5">
            <p className="hidden text-[0.8125rem] text-faint sm:block">
              Free · No card required · 10 minutes
            </p>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main" className="frame-narrow pb-32 pt-16 lg:pt-24">
        <div className="pb-14">
          <p className="label flex items-center gap-3 pb-6">
            <span className="inline-block h-px w-8 bg-oxide" />
            The brief
          </p>
          <h1 className="text-display max-w-[14ch]">
            Tell us about
            <br />
            the business.
          </h1>
          <p className="max-w-[54ch] pt-8 text-lede text-soft pretty">
            About ten minutes. It is the only paperwork in the whole process, and it is the thing
            that makes the discovery call worth your evening.
          </p>
        </div>

        <BookingWizard days={calendar.days} studioTimezone={calendar.studioTimezone} />
      </main>
    </div>
  );
}
