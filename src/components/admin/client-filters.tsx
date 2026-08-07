"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { PIPELINE_STAGES } from "@/lib/pipeline";
import { cn, humanise } from "@/lib/utils";

const STATUSES = ["all", "ENQUIRY", "ACTIVE", "DELIVERED", "RETAINED", "DORMANT", "LOST"];

/**
 * Client list filters.
 *
 * State lives in the URL rather than in component state, so a filtered view can
 * be bookmarked, shared, or opened in a second tab — which is what people
 * actually do with a list they use every day. The search box debounces so the
 * server isn't queried on every keystroke.
 */
export function ClientFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const [query, setQuery] = useState(params.get("q") ?? "");
  const status = params.get("status") ?? "all";
  const stage = params.get("stage") ?? "all";

  const push = (next: Record<string, string | undefined>) => {
    const search = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (!value || value === "all") search.delete(key);
      else search.set(key, value);
    }
    startTransition(() => router.replace(`${pathname}?${search.toString()}`, { scroll: false }));
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (query !== (params.get("q") ?? "")) push({ q: query || undefined });
    }, 260);
    return () => clearTimeout(timer);
    // `push` and `params` are stable enough for this debounce; re-running on
    // every params change would fight the user's typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="relative">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, order number, email, phone…"
          aria-label="Search clients"
          className="w-72 border-0 border-b border-line-strong bg-transparent pb-2 pl-5 text-[0.875rem] outline-none transition-colors placeholder:text-faint/70 hover:border-ink/50 focus:border-oxide"
        />
        <svg
          viewBox="0 0 14 14"
          className="pointer-events-none absolute left-0 top-[3px] h-3.5 w-3.5 text-faint"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          aria-hidden
        >
          <circle cx="6" cy="6" r="4.5" />
          <path d="M9.5 9.5 13 13" />
        </svg>
        {pending ? (
          <span className="absolute right-0 top-1 font-mono text-[0.5625rem] uppercase tracking-[0.14em] text-faint">
            …
          </span>
        ) : null}
      </div>

      <FilterGroup
        label="Status"
        options={STATUSES.map((value) => ({ value, label: value === "all" ? "All" : humanise(value) }))}
        active={status}
        onChange={(value) => push({ status: value })}
      />

      <label className="flex items-center gap-2">
        <span className="label">Stage</span>
        <select
          value={stage}
          onChange={(event) => push({ stage: event.target.value })}
          className="cursor-pointer border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
        >
          <option value="all">All stages</option>
          {PIPELINE_STAGES.map((value) => (
            <option key={value} value={value}>
              {humanise(value)}
            </option>
          ))}
        </select>
      </label>

      {(query || status !== "all" || stage !== "all") && (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            startTransition(() => router.replace(pathname, { scroll: false }));
          }}
          className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-oxide hover:underline"
        >
          Clear
        </button>
      )}
    </div>
  );
}

function FilterGroup({
  label,
  options,
  active,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  active: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              "border px-2 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.12em] transition-colors duration-200",
              active === option.value
                ? "border-ink bg-ink text-paper"
                : "border-line-strong text-faint hover:border-ink hover:text-ink",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
