import Link from "next/link";

import { HaldenMark } from "@/components/brand/logo";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { BRAND, displayLegalName } from "@/lib/brand";

const COLUMNS = [
  {
    heading: "Studio",
    links: [
      { href: "/work", label: "Selected work" },
      { href: "/process", label: "How we work" },
      { href: "/studio", label: "About Halden" },
      { href: "/system", label: "Design system" },
    ],
  },
  {
    heading: "Services",
    links: [
      { href: "/services", label: "What we do" },
      { href: "/services/hosting", label: "Managed hosting" },
      { href: "/services/maintenance", label: "Maintenance" },
      { href: "/pricing", label: "Pricing guide" },
    ],
  },
  {
    heading: "Clients",
    links: [
      { href: "/book", label: "Book a discovery call" },
      { href: "/sign-in", label: "Client portal" },
      { href: "/faq", label: "Questions" },
      { href: "/contact", label: "Contact" },
    ],
  },
];

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden border-t border-line bg-inverse text-ink-inverse">
      <div className="grain absolute inset-0" aria-hidden />

      <div className="frame relative">
        {/* Closing call to action, set at display scale. */}
        <div className="grid gap-12 border-b border-line-inverse py-band-tight lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-7">
            <p className="label pb-6 text-ink-inverse/50">Next step</p>
            <h2 className="text-display max-w-[14ch]">
              See it finished
              <br />
              before you decide.
            </h2>
          </div>
          <div className="flex flex-col justify-end gap-8 lg:col-span-5 lg:col-start-8">
            <p className="max-w-[42ch] text-lede text-ink-inverse/65 pretty">
              Ten minutes on the brief, forty-five on a call, and we build the whole thing. You see
              your website finished, free, before any money is discussed.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <ButtonLink
                href="/book"
                size="lg"
                className="bg-paper text-ink hover:text-ink"
              >
                Book your discovery call
                <Arrow />
              </ButtonLink>
              <span className="text-[0.8125rem] text-ink-inverse/45">
                Evenings & weekends · No card required
              </span>
            </div>
          </div>
        </div>

        {/* Directory */}
        <div className="grid gap-12 py-16 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-4">
            <HaldenMark className="h-7 w-7" />
            <p className="max-w-[30ch] pt-6 text-[0.9375rem] leading-relaxed text-ink-inverse/60">
              {BRAND.tagline} {BRAND.location ? `A ${BRAND.location} studio building` : "Building"}{" "}
              bespoke websites for businesses that intend to last.
            </p>
            <p className="pt-6 font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-ink-inverse/35">
              {BRAND.etymology}
            </p>
          </div>

          {COLUMNS.map((column) => (
            <nav key={column.heading} aria-label={column.heading} className="lg:col-span-2">
              <p className="label pb-5 text-ink-inverse/40">{column.heading}</p>
              <ul className="flex flex-col gap-3">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="link-wipe text-[0.875rem] text-ink-inverse/70 transition-colors duration-300 hover:text-ink-inverse"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          <div className="lg:col-span-2">
            <p className="label pb-5 text-ink-inverse/40">Direct</p>
            <ul className="flex flex-col gap-3 text-[0.875rem] text-ink-inverse/70">
              <li>
                <a href={`mailto:${BRAND.email}`} className="link-wipe hover:text-ink-inverse">
                  {BRAND.email}
                </a>
              </li>
              {BRAND.phone ? (
                <li>
                  <a href={`tel:${BRAND.phone.replace(/\s/g, "")}`} className="link-wipe hover:text-ink-inverse">
                    {BRAND.phone}
                  </a>
                </li>
              ) : null}
              {BRAND.location ? (
                <li className="pt-2 text-ink-inverse/40">
                  {BRAND.location}
                  <br />
                  United Kingdom
                </li>
              ) : null}
            </ul>
          </div>
        </div>

        {/* Legal */}
        <div className="flex flex-col gap-4 border-t border-line-inverse py-8 sm:flex-row sm:items-center sm:justify-between">
          {/* Company registration is only asserted once it genuinely exists. */}
          <p className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-ink-inverse/35">
            © {year} {displayLegalName()}
            {BRAND.companyNumber ? ` · Registered in England no. ${BRAND.companyNumber}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/legal/privacy" className="text-[0.8125rem] text-ink-inverse/45 hover:text-ink-inverse">
              Privacy
            </Link>
            <Link href="/legal/terms" className="text-[0.8125rem] text-ink-inverse/45 hover:text-ink-inverse">
              Terms
            </Link>
            <p className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-ink-inverse/35">
              No payments taken on this site
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
