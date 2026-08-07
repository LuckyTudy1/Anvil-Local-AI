"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { signOut } from "@/app/(auth)/sign-in/actions";
import { HaldenMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/site/theme";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/**
 * Admin chrome.
 *
 * Denser than the client portal on purpose: this is a tool someone uses for
 * hours, not a page they visit twice a month. Tighter type, tighter rows,
 * grouped navigation, and a command palette on ⌘K because the studio knows
 * where it's going.
 */

const GROUPS = [
  {
    heading: "Studio",
    items: [
      { href: "/admin", label: "Overview", exact: true },
      { href: "/admin/pipeline", label: "Pipeline" },
      { href: "/admin/calendar", label: "Diary" },
      { href: "/admin/messages", label: "Messages", badgeKey: "messages" as const },
    ],
  },
  {
    heading: "Clients",
    items: [
      { href: "/admin/clients", label: "All clients" },
      { href: "/admin/hosting", label: "Hosting" },
      { href: "/admin/domains", label: "Domains" },
      { href: "/admin/maintenance", label: "Changes", badgeKey: "changes" as const },
    ],
  },
  {
    heading: "Money",
    items: [
      { href: "/admin/invoices", label: "Invoices", badgeKey: "overdue" as const },
      { href: "/admin/annual", label: "Year end" },
      { href: "/admin/analytics", label: "Analytics" },
    ],
  },
  {
    heading: "Settings",
    items: [
      { href: "/admin/change-types", label: "Change catalogue" },
      { href: "/admin/availability", label: "Availability" },
    ],
  },
];

export type AdminBadges = { messages: number; changes: number; overdue: number };

export function AdminShell({
  children,
  name,
  badges,
}: {
  children: React.ReactNode;
  name: string;
  badges: AdminBadges;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside
        className={cn(
          "border-line bg-raised lg:sticky lg:top-0 lg:h-svh lg:border-r",
          open ? "block" : "hidden lg:block",
        )}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-3 border-b border-line px-5 py-4">
            <HaldenMark className="h-5 w-5" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[0.625rem] uppercase tracking-[0.16em] text-ink">Halden</p>
              <p className="font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-faint">
                Operations
              </p>
            </div>
          </div>

          <nav aria-label="Admin" className="flex-1 overflow-y-auto py-4">
            {GROUPS.map((group) => (
              <div key={group.heading} className="pb-5">
                <p className="label px-5 pb-2 text-[0.5625rem]">{group.heading}</p>
                <ul>
                  {group.items.map((item) => {
                    const active = isActive(item.href, "exact" in item ? item.exact : false);
                    const count = "badgeKey" in item && item.badgeKey ? badges[item.badgeKey] : 0;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex items-center gap-2 border-l-2 px-5 py-[7px] text-[0.8125rem] transition-colors duration-200",
                            active
                              ? "border-oxide bg-sunken text-ink"
                              : "border-transparent text-soft hover:bg-sunken/50 hover:text-ink",
                          )}
                        >
                          <span className="flex-1">{item.label}</span>
                          {count > 0 ? (
                            <Badge tone={item.badgeKey === "overdue" ? "critical" : "oxide"} className="px-1.5 py-0">
                              {count}
                            </Badge>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="border-t border-line px-5 py-4">
            <p className="pb-1 text-[0.75rem] text-ink">{name}</p>
            <div className="flex items-center justify-between">
              <form action={signOut}>
                <button type="submit" className="text-[0.6875rem] text-faint transition-colors hover:text-oxide">
                  Sign out
                </button>
              </form>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-paper/90 px-5 py-3 backdrop-blur-xl lg:hidden">
        <Link href="/admin" className="flex items-center gap-2">
          <HaldenMark className="h-5 w-5" />
          <span className="font-mono text-[0.625rem] uppercase tracking-[0.16em]">Operations</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="border border-line-strong px-3 py-1.5 font-mono text-[0.625rem] uppercase tracking-[0.14em]"
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>

      <main id="main" className="min-w-0">
        {children}
      </main>
    </div>
  );
}

export function AdminHeader({
  title,
  lede,
  action,
  meta,
}: {
  title: string;
  lede?: string;
  action?: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <header className="border-b border-line px-6 pb-6 pt-8 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <h1 className="font-display text-[clamp(1.5rem,1.2rem+1.1vw,2.125rem)] leading-none tracking-[-0.03em]">
            {title}
          </h1>
          {lede ? <p className="max-w-[64ch] pt-3 text-[0.875rem] leading-relaxed text-soft pretty">{lede}</p> : null}
          {meta ? <div className="pt-4">{meta}</div> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </header>
  );
}
