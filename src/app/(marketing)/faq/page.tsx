import type { Metadata } from "next";

import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/primitives";
import { FAQS } from "@/content/site";

export const metadata: Metadata = {
  title: "Questions",
  description:
    "Straight answers about cost, timelines, hosting and how the free-preview arrangement actually works.",
};

/** FAQ structured data. Every answer here is one we can stand behind. */
function FaqSchema() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />;
}

export default function FaqPage() {
  return (
    <>
      <FaqSchema />
      <div className="frame band grid gap-14 pt-[120px] lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-4">
          <Reveal>
            <SectionHead eyebrow="Questions" title="Ask us anything." className="pb-8" />
            <p className="max-w-[38ch] text-[0.9375rem] leading-relaxed text-soft pretty">
              Mostly about the money, which is fair — the arrangement is unusual enough that people
              assume there must be a catch. There isn't one, and the answers below explain exactly
              why it works.
            </p>
            <div className="pt-8">
              <ButtonLink href="/book" size="md">
                Book a discovery call
                <Arrow />
              </ButtonLink>
            </div>
          </Reveal>
        </div>

        <div className="lg:col-span-7 lg:col-start-6">
          <FaqAccordion />
        </div>
      </div>
    </>
  );
}
