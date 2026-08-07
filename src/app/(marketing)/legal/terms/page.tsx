import type { Metadata } from "next";

import { BRAND, displayLegalName } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Terms",
  description: "How Halden engagements work — the free preview, pricing, hosting and ownership.",
};

/**
 * Terms of engagement. Describes the model this platform actually implements.
 * Have a solicitor review before launch.
 */
export default function TermsPage() {
  return (
    <div className="frame-narrow band pt-[120px]">
      <p className="label flex items-center gap-3 pb-6">
        <span className="inline-block h-px w-8 bg-oxide" />
        Legal
      </p>
      <h1 className="text-display">Terms</h1>
      <p className="max-w-[60ch] pt-8 text-lede text-soft pretty">
        The arrangement in plain English. A full contract is issued before work begins on any
        project; this is a summary of what it says.
      </p>

      <div className="max-w-[68ch] pt-14">
        {[
          {
            h: "The free preview",
            p: [
              "We design and build your website in full, and show it to you finished, before any payment is requested. Up to and including the revisions stage you owe us nothing and are under no obligation to proceed.",
              "If you decide not to go ahead, you owe nothing. The preview link is withdrawn and the work remains ours — you do not receive the code or design, because you have not bought it.",
            ],
          },
          {
            h: "Price and payment",
            p: [
              "The price is agreed at the final review, verbally on a call and then confirmed in writing. It does not change afterwards unless you ask for something that was not in the agreed scope, and we will tell you the cost before we start.",
              "Payment is made against an invoice sent by email and raised in our accounting system. No payment is ever taken on this website. Invoices are due within fourteen days unless we agree otherwise in writing.",
            ],
          },
          {
            h: "What you own",
            p: [
              "On payment in full, the design and code of your website become yours outright, along with all content you supplied. We hand over everything, documented, in a form you can take elsewhere.",
              "Your domain is registered in your own name from the outset and is never ours to hold. We retain the right to describe and display the work in our own portfolio, unless you ask us not to.",
            ],
          },
          {
            h: "Hosting and maintenance",
            p: [
              "Managed hosting is optional and billed annually in advance by invoice. It renews automatically unless you tell us otherwise, and you may cancel at any time — we will hand over your site, content and DNS cleanly at the end of the paid term.",
              "Minor changes are included at no cost while you host with us. Larger work is quoted and approved in writing before it starts.",
            ],
          },
          {
            h: "Your responsibilities",
            p: [
              "Supplying content and feedback in reasonable time, and confirming that anything you give us — text, images, logos — is yours to use.",
              "Projects paused by a client for more than sixty days may be re-scoped and re-quoted, because our capacity was reserved for it.",
            ],
          },
          {
            h: "Liability",
            p: [
              "We are liable for the work we do, up to the value of the fees paid for it. We are not liable for indirect or consequential losses such as lost profits.",
              "Nothing here limits liability for death, personal injury, or fraud — nor can it.",
            ],
          },
          {
            h: "Governing law",
            p: ["These terms are governed by the law of England and Wales."],
          },
        ].map((section) => (
          <section key={section.h} className="border-t border-line pt-8 pb-10">
            <h2 className="font-display text-heading pb-4">{section.h}</h2>
            {section.p.map((paragraph) => (
              <p key={paragraph} className="pb-4 text-[0.9375rem] leading-[1.75] text-soft pretty">
                {paragraph}
              </p>
            ))}
          </section>
        ))}

        <section className="border-t border-line pt-8">
          <p className="text-[0.9375rem] leading-[1.75] text-soft">
            Questions:{" "}
            <a href={`mailto:${BRAND.email}`} className="link-wipe text-oxide">
              {BRAND.email}
            </a>
            {" — "}
            {displayLegalName()}.
          </p>
        </section>
      </div>
    </div>
  );
}
