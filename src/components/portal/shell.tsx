"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { signOut } from "@/app/(auth)/sign-in/actions";
import { HaldenLogo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/site/theme";
import { Badge } from "@/components/ui/primitives";
import { cn, initials } from "@/lib/utils";

/**
 * Portal chrome.
 *
 * A rail rather than a sidebar of cards: hairline dividers, a hanging index,
 * and the order number given permanent residence at the top because it is the
 * thing clients are asked for on every call.
 */

type NavItem = { href: string; label: string; index: string; badge?: number };

export function PortalShell({
  children,
  orderNumber,
  businessName,
  contactName,
  unreadMessages,
  hasHosting,
}: {
  children: React.ReactNode;
  orderNumber: string;
  businessName: string;
  contactName: string;
  unreadMessages: number;
  hasHosting: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const items: NavItem[] = [
    { href: "/dashboard", label: "Overview", index: "01" },
    { href: "/dashboard/appointments", label: "Appointments", index: "02" },
    { href: "/dashboard/files", label: "Files", index: "03" },
    { href: "/dashboard/messages", label: "Messages", index: "04", badge: unreadMessages },
    ...(hasHosting
      ? [
          { href: "/dashboard/hosting", label: "Hosting", index: "05" },
          { href: "/dashboard/maintenance", label: "Changes", index: "06" },
          { href: "/dashboard/invoices", label: "Invoices", index: "07" },
        ]
      : [{ href: "/dashboard/invoices", label: "Invoices", index: "05" }]),
  ];

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === href : pathname.startsWith(href);

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[17rem_1fr]">
      {/* Rail */}
      <aside
        className={cn(
          "border-line bg-raised lg:sticky lg:top-0 lg:h-svh lg:border-r",
          open ? "block" : "hidden lg:block",
        )}
      >
        <div className="flex h-full flex-col">
          <div className="border-b border-line p-6">
            <Link href="/" aria-label="Halden — home" className="inline-block transition-opacity hover:opacity-70">
              <HaldenLogo className="h-5" />
            </Link>

            <div className="pt-7">
              <p className="label pb-2">Order number</p>
              <p className="tnum text-[1.0625rem] text-ink">{orderNumber}</p>
              <p className="truncate pt-2 text-[0.8125rem] text-soft">{businessName}</p>
            </div>
          </div>

          <nav aria-label="Portal" className="flex-1 overflow-y-auto p-3">
            <ul>
              {items.map((item) => {
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex items-center gap-3.5 border-l-2 px-4 py-2.5 transition-colors duration-250",
                        active
                          ? "border-oxide bg-sunken text-ink"
                          : "border-transparent text-soft hover:border-line-strong hover:text-ink",
                      )}
                    >
                      <span className={cn("index-marker w-4", !active && "text-faint")}>{item.index}</span>
                      <span className="flex-1 text-[0.875rem]">{item.label}</span>
                      {item.badge ? (
                        <Badge tone="oxide" className="px-1.5 py-0">
                          {item.badge}
                        </Badge>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="border-t border-line p-4">
            {/* The one message that matters most, kept permanently in view. */}
            <p className="border-l-2 border-positive bg-positive-wash px-3 py-2.5 text-[0.75rem] leading-relaxed text-ink">
              No payments are taken here. Invoices are emailed separately.
            </p>

            <div className="flex items-center gap-3 pt-4">
              <span className="grid h-8 w-8 shrink-0 place-items-center bg-ink font-mono text-[0.625rem] text-paper">
                {initials(contactName)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8125rem] text-ink">{contactName}</span>
                <form action={signOut}>
                  <button type="submit" className="text-[0.75rem] text-faint transition-colors hover:text-oxide">
                    Sign out
                  </button>
                </form>
              </span>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile bar */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-paper/90 px-5 py-3 backdrop-blur-xl lg:hidden">
        <Link href="/dashboard" aria-label="Portal home">
          <HaldenLogo className="h-5" />
        </Link>
        <div className="flex items-center gap-3">
          <span className="tnum text-[0.75rem] text-faint">{orderNumber}</span>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="border border-line-strong px-3 py-1.5 font-mono text-[0.625rem] uppercase tracking-[0.14em]"
          >
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </div>

      <main id="main" className="min-w-0">
        {children}
      </main>
    </div>
  );
}

/** Consistent page head across every portal screen. */
export function PortalHeader({
  index,
  title,
  lede,
  action,
}: {
  index: string;
  title: string;
  lede?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-6 border-b border-line px-6 pb-8 pt-10 lg:px-10 lg:pt-14">
      <div>
        <p className="label flex items-center gap-2 pb-4">
          <span className="text-oxide">{index}</span>
          <span aria-hidden>—</span>
          {title}
        </p>
        <h1 className="font-display text-[clamp(1.75rem,1.3rem+1.6vw,2.75rem)] leading-none tracking-[-0.03em]">
          {title}
        </h1>
        {lede ? <p className="max-w-[58ch] pt-4 text-[0.9375rem] leading-relaxed text-soft pretty">{lede}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
