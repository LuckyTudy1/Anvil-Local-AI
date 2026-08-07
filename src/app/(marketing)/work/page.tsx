import type { Metadata } from "next";

import { WorkIndex } from "@/components/marketing/work-index";
import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/primitives";
import { CASE_STUDIES } from "@/content/work";

export const metadata: Metadata = {
  title: "Work",
  description:
    "Case studies from Halden — published only with the client's permission, with figures taken from their own analytics.",
};

export default function WorkPage() {
  if (CASE_STUDIES.length === 0) {
    return (
      <div className="frame band pt-[120px]">
        <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <Reveal>
              <p className="label flex items-center gap-3 pb-6">
                <span className="inline-block h-px w-8 bg-oxide" />
                The work
              </p>
              <h1 className="text-display max-w-[10ch]">
                Nothing to
                <br />
                show yet.
              </h1>
            </Reveal>
          </div>

          <div className="lg:col-span-6 lg:col-start-7">
            <Reveal delay={120}>
              <div className="space-y-6 text-lede text-soft pretty">
                <p>
                  Halden is a new studio, so this page is empty. It would be trivial to fill it
                  with invented clients and impressive-looking percentages — that is standard
                  practice, and it is why nobody believes agency case studies.
                </p>
                <p>
                  When there is work here, it will be real. The actual site, live and linkable.
                  Figures pulled from the client's own analytics rather than remembered. The
                  client's own words, quoted verbatim and approved by them before publication.
                  Including the parts that were harder than expected.
                </p>
                <p className="text-ink">
                  Until then, the way we work removes the risk that an empty portfolio would
                  normally carry: you see your finished website, in full, before you commit to
                  anything at all.
                </p>
              </div>
            </Reveal>

            <Reveal delay={200}>
              <div className="flex flex-wrap items-center gap-4 pt-10">
                <ButtonLink href="/book" size="lg">
                  Book a discovery call
                  <Arrow />
                </ButtonLink>
                <ButtonLink href="/process" variant="secondary" size="lg">
                  How it works
                </ButtonLink>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="frame band pt-[120px]">
      <Reveal>
        <SectionHead
          eyebrow="Selected work"
          title="What changed for them."
          lede="Every figure below is measured from the client's own analytics and published with their permission."
          className="max-w-3xl pb-16"
        />
      </Reveal>
      <WorkIndex />
    </div>
  );
}
