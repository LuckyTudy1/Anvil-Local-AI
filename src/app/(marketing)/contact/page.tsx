import type { Metadata } from "next";

import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/primitives";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Contact",
  description: "Book a discovery call, or just email us. Evenings and weekends.",
};

export default function ContactPage() {
  return (
    <div className="frame band grid gap-14 pt-[120px] lg:grid-cols-12 lg:gap-16">
      <div className="lg:col-span-5">
        <Reveal>
          <SectionHead eyebrow="Contact" title="Get in touch." className="pb-8" />
          <p className="max-w-[42ch] text-lede text-soft pretty">
            The most useful thing you can do is book a discovery call — it takes ten minutes to
            fill in the brief, and the call itself is free with nothing owed afterwards.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-8">
            <ButtonLink href="/book" size="lg">
              Book a discovery call
              <Arrow />
            </ButtonLink>
          </div>
        </Reveal>
      </div>

      <div className="lg:col-span-6 lg:col-start-7">
        <Reveal delay={120}>
          <dl className="divide-y divide-line border-t border-line">
            <div className="grid grid-cols-[8rem_1fr] gap-4 py-5">
              <dt className="label pt-1">Email</dt>
              <dd>
                <a href={`mailto:${BRAND.email}`} className="link-wipe text-[1.0625rem] text-ink">
                  {BRAND.email}
                </a>
                <p className="pt-1.5 text-[0.8125rem] text-faint">
                  Replies reach a person, not a queue.
                </p>
              </dd>
            </div>

            {BRAND.phone ? (
              <div className="grid grid-cols-[8rem_1fr] gap-4 py-5">
                <dt className="label pt-1">Phone</dt>
                <dd>
                  <a href={`tel:${BRAND.phone.replace(/\s/g, "")}`} className="link-wipe text-[1.0625rem] text-ink">
                    {BRAND.phone}
                  </a>
                </dd>
              </div>
            ) : null}

            <div className="grid grid-cols-[8rem_1fr] gap-4 py-5">
              <dt className="label pt-1">Calls</dt>
              <dd className="text-[0.9375rem] text-soft">
                Weekdays from 6pm, weekends from 10am.
                <p className="pt-1.5 text-[0.8125rem] text-faint">
                  The booking calendar converts to your timezone automatically.
                </p>
              </dd>
            </div>

            <div className="grid grid-cols-[8rem_1fr] gap-4 py-5">
              <dt className="label pt-1">Existing client</dt>
              <dd className="text-[0.9375rem] text-soft">
                Message us from your{" "}
                <a href="/sign-in" className="text-oxide underline underline-offset-2">
                  portal
                </a>{" "}
                — it keeps everything against your project.
              </dd>
            </div>

            {BRAND.location ? (
              <div className="grid grid-cols-[8rem_1fr] gap-4 py-5">
                <dt className="label pt-1">Based in</dt>
                <dd className="text-[0.9375rem] text-soft">{BRAND.location}, United Kingdom</dd>
              </div>
            ) : null}
          </dl>

          <p className="pt-8 text-[0.8125rem] leading-relaxed text-faint pretty">
            We never ask for card details by email, and there is no payment page anywhere on this
            website. If you receive a message claiming otherwise, it did not come from us.
          </p>
        </Reveal>
      </div>
    </div>
  );
}
