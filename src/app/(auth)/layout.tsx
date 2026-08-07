import Link from "next/link";

import { HaldenLogo, HaldenMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/site/theme";
import { BRAND, displayLegalName } from "@/lib/brand";

/**
 * Sign-in shell.
 *
 * Split down the middle: the form on paper, a plate of ink beside it carrying
 * the one thing worth repeating at this moment — that nothing has been charged.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1fr_minmax(0,34rem)]">
      {/* Plate */}
      <aside className="relative hidden overflow-hidden bg-inverse text-ink-inverse lg:block">
        <div className="grain absolute inset-0" aria-hidden />

        {/* The mark, blown up and cropped — the identity as wallpaper. */}
        <svg
          viewBox="0 0 64 64"
          className="absolute -left-[18%] top-1/2 h-[130%] -translate-y-1/2 text-ink-inverse/[0.045]"
          fill="currentColor"
          aria-hidden
        >
          <path d="M14 6h6v52h-6z" />
          <path d="M44 6h6v52h-6z" />
          <path d="M4 24h56v6H4z" />
        </svg>

        <div className="relative flex h-full flex-col justify-between p-12 xl:p-16">
          <Link href="/" aria-label="Halden — home" className="transition-opacity hover:opacity-70">
            <HaldenLogo className="h-6" />
          </Link>

          <div>
            <p className="label pb-6 text-ink-inverse/40">Your project portal</p>
            <p className="max-w-[22ch] font-display text-[clamp(2rem,1.4rem+2vw,3.25rem)] leading-[0.98] tracking-[-0.035em]">
              Everything about your website, in one place.
            </p>
            <ul className="flex max-w-[36ch] flex-col gap-3 pt-10">
              {[
                "Your appointments — move or cancel them yourself",
                "Files, logos and brand assets, both directions",
                "Messages that reach a person, not a queue",
                "Live project stage and hosting status",
                "Invoices, with links to pay them externally",
              ].map((item) => (
                <li key={item} className="flex gap-3 text-[0.875rem] leading-relaxed text-ink-inverse/60">
                  <span className="mt-[10px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <p className="max-w-[38ch] border-t border-line-inverse pt-6 text-[0.8125rem] leading-relaxed text-ink-inverse/45">
            Halden takes no payments online. Nothing in this portal will ever ask you for card
            details — invoices are raised separately and paid from the link on the invoice itself.
          </p>
        </div>
      </aside>

      {/* Form */}
      <main id="main" className="relative flex flex-col">
        <div className="flex items-center justify-between p-6 lg:justify-end">
          <Link href="/" aria-label="Halden — home" className="lg:hidden">
            <HaldenMark className="h-6 w-6" />
          </Link>
          <ThemeToggle />
        </div>

        <div className="flex flex-1 items-center">
          <div className="w-full px-6 pb-16 sm:px-10 lg:px-14">{children}</div>
        </div>

        <footer className="p-6 lg:px-14">
          <p className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-faint">
            {[displayLegalName(), BRAND.location].filter(Boolean).join(" · ")}
          </p>
        </footer>
      </main>
    </div>
  );
}
