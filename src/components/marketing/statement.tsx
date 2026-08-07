import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { displayLegalName } from "@/lib/brand";

/**
 * The free-preview promise, drawn as a statement of account.
 *
 * The single most important thing this business has to communicate is that
 * nothing is owed until the website is finished and approved. Saying it in a
 * paragraph is forgettable. Rendering it as an itemised statement where every
 * line reads £0.00 until the final review is not — it makes the argument
 * visually, in the format the reader already knows how to parse.
 */

const LINES = [
  { stage: "01", item: "Brief", detail: "Ten minutes of your time", amount: "£0.00" },
  { stage: "02", item: "Discovery call", detail: "45 minutes · Strategy note written up", amount: "£0.00" },
  { stage: "03", item: "Design & build", detail: "The complete website, at our risk", amount: "£0.00" },
  { stage: "04", item: "Your preview", detail: "The finished site, on a private link", amount: "£0.00" },
  { stage: "05", item: "Revisions", detail: "Every note worked through", amount: "£0.00" },
];

export function Statement() {
  return (
    <section className="relative overflow-hidden border-b border-line bg-sunken">
      <div className="grain pointer-events-none absolute inset-0" aria-hidden />

      <div className="frame relative grid gap-14 band lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <Reveal>
            <p className="label pb-6">
              <span className="text-oxide">02</span> — The arrangement
            </p>
            <h2 className="text-title max-w-[14ch]">
              You don't pay for a promise.
            </h2>
            <div className="max-w-[46ch] space-y-5 pt-8 text-lede text-soft pretty">
              {/* Describes the common arrangement, without asserting what any
                  specific competitor does. */}
              <p>
                The usual arrangement is half up front against a flat mockup — which means buying
                a description of a website from someone you have met once.
              </p>
              <p>
                We do it the other way round. We build the entire thing — real, working, on your
                phone — and hand it to you before we discuss money. The invoice comes after you
                have seen it, tested it, and told us it's right.
              </p>
            </div>
          </Reveal>

          <Reveal delay={140}>
            <div className="flex flex-wrap items-center gap-4 pt-10">
              <ButtonLink href="/book" size="md">
                Start with the brief
                <Arrow />
              </ButtonLink>
              <span className="text-[0.8125rem] text-faint">No card. No deposit. No catch.</span>
            </div>
          </Reveal>
        </div>

        {/* The statement itself */}
        <div className="lg:col-span-6 lg:col-start-7">
          <Reveal delay={200}>
            <div className="border border-line-strong bg-raised shadow-[var(--shadow-page)]">
              {/* Head */}
              <div className="flex items-start justify-between gap-6 border-b border-line-strong p-6 lg:p-8">
                <div>
                  <p className="font-display text-[1.375rem] leading-none tracking-[-0.02em]">
                    Statement of account
                  </p>
                  <p className="label pt-2.5">Illustrative · {displayLegalName()}</p>
                </div>
                <div className="text-right">
                  <p className="label pb-1.5">Balance due</p>
                  <p className="font-display text-[1.75rem] leading-none tracking-[-0.03em] text-positive">
                    £0.00
                  </p>
                </div>
              </div>

              {/* Lines */}
              <ol>
                {LINES.map((line) => (
                  <li
                    key={line.stage}
                    className="flex items-baseline gap-4 border-b border-line px-6 py-4 lg:px-8"
                  >
                    <span className="index-marker w-5 shrink-0">{line.stage}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.9375rem] text-ink">{line.item}</span>
                      <span className="block pt-0.5 text-[0.8125rem] text-faint">{line.detail}</span>
                    </span>
                    <span className="tnum shrink-0 text-[0.9375rem] text-soft">{line.amount}</span>
                  </li>
                ))}

                {/* The turn */}
                <li className="flex items-baseline gap-4 border-b border-line bg-oxide-wash px-6 py-5 lg:px-8">
                  <span className="index-marker w-5 shrink-0">06</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9375rem] font-medium text-ink">
                      Final review — scope and price agreed
                    </span>
                    <span className="block pt-0.5 text-[0.8125rem] text-soft">
                      Invoiced separately, by email. Never on this website.
                    </span>
                  </span>
                  <span className="tnum shrink-0 text-[0.9375rem] text-oxide">Quoted</span>
                </li>
              </ol>

              {/* Foot */}
              <div className="flex flex-col gap-3 p-6 lg:p-8">
                <div className="flex items-baseline justify-between">
                  <span className="label">Payable before stage 06</span>
                  <span className="tnum text-[1.125rem] text-ink">£0.00</span>
                </div>
                <hr className="rule" />
                <p className="pt-1 text-[0.8125rem] leading-relaxed text-faint pretty">
                  Halden does not process payments. There is no checkout on this website and we
                  never ask for card details — which also means there is nothing here worth
                  stealing. Invoices are raised in our accounting system and paid from the link on
                  the invoice.
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
