"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { HaldenLogo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/site/theme";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/work", label: "Work", index: "01" },
  { href: "/process", label: "Process", index: "02" },
  { href: "/services", label: "Services", index: "03" },
  { href: "/pricing", label: "Pricing", index: "04" },
  { href: "/studio", label: "Studio", index: "05" },
];

export function Header() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  // The menu owns the viewport while it's open.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-500",
          scrolled && !open
            ? "border-b border-line bg-paper/80 backdrop-blur-xl"
            : "border-b border-transparent",
        )}
      >
        <div className="frame flex h-[72px] items-center justify-between gap-8">
          <Link
            href="/"
            aria-label="Halden — home"
            className="relative z-10 shrink-0 transition-opacity duration-300 hover:opacity-70"
          >
            <HaldenLogo className="h-[22px]" />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-9 lg:flex">
            {NAV.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "link-wipe text-[0.875rem] transition-colors duration-300",
                    active ? "text-ink" : "text-soft hover:text-ink",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle className="hidden sm:flex" />
            <Link
              href="/sign-in"
              className="hidden text-[0.875rem] text-soft transition-colors duration-300 hover:text-ink sm:block"
            >
              Client portal
            </Link>
            <ButtonLink href="/book" size="sm" className="hidden sm:inline-flex">
              Book a call
              <Arrow />
            </ButtonLink>

            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              className="relative z-10 flex h-9 w-9 flex-col items-center justify-center gap-[5px] lg:hidden"
            >
              <span
                className={cn(
                  "block h-px w-5 bg-ink transition-transform duration-400 ease-[cubic-bezier(0.83,0,0.17,1)]",
                  open && "translate-y-[3px] rotate-45",
                )}
              />
              <span
                className={cn(
                  "block h-px w-5 bg-ink transition-transform duration-400 ease-[cubic-bezier(0.83,0,0.17,1)]",
                  open && "-translate-y-[3px] -rotate-45",
                )}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Full-bleed menu. Items rise in sequence as the panel wipes down. */}
      <div
        id="mobile-menu"
        className={cn(
          "fixed inset-0 z-40 bg-paper transition-[clip-path] duration-[700ms] ease-[cubic-bezier(0.83,0,0.17,1)] lg:hidden",
          open ? "pointer-events-auto [clip-path:inset(0_0_0%_0)]" : "pointer-events-none [clip-path:inset(0_0_100%_0)]",
        )}
        aria-hidden={!open}
      >
        <div className="frame flex h-full flex-col justify-between pb-12 pt-28">
          <nav aria-label="Mobile" className="flex flex-col">
            {NAV.map((item, index) => (
              <Link
                key={item.href}
                href={item.href}
                tabIndex={open ? 0 : -1}
                className="group flex items-baseline gap-5 border-b border-line py-5"
                style={{
                  transition: "opacity 600ms, transform 600ms",
                  transitionDelay: `${open ? 180 + index * 60 : 0}ms`,
                  opacity: open ? 1 : 0,
                  transform: open ? "none" : "translateY(20px)",
                }}
              >
                <span className="index-marker">{item.index}</span>
                <span className="font-display text-[2.25rem] leading-none tracking-[-0.03em] transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-2">
                  {item.label}
                </span>
              </Link>
            ))}
          </nav>

          <div
            className="flex flex-col gap-5"
            style={{
              transition: "opacity 600ms",
              transitionDelay: `${open ? 480 : 0}ms`,
              opacity: open ? 1 : 0,
            }}
          >
            <ButtonLink href="/book" size="lg" className="w-full">
              Book your discovery call
              <Arrow />
            </ButtonLink>
            <div className="flex items-center justify-between">
              <Link href="/sign-in" tabIndex={open ? 0 : -1} className="text-[0.9375rem] text-soft">
                Client portal
              </Link>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
