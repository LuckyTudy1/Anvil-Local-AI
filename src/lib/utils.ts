import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Money is stored as integer pence. Never format from a float. */
export function formatMoney(
  pence: number | null | undefined,
  opts: { currency?: string; showPence?: boolean } = {},
) {
  const { currency = "GBP", showPence = false } = opts;
  if (pence === null || pence === undefined) return "—";
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: showPence || pence % 100 !== 0 ? 2 : 0,
    maximumFractionDigits: showPence || pence % 100 !== 0 ? 2 : 0,
  }).format(pence / 100);
}

/** Compact form for dashboard tiles: £12.4k, £1.2m. */
export function formatMoneyCompact(pence: number | null | undefined, currency = "GBP") {
  if (pence === null || pence === undefined) return "—";
  // Compact notation renders zero as "£0.0", which reads like a rounding
  // artefact rather than a number. Zero is worth stating cleanly.
  if (pence === 0) return formatMoney(0, { currency });
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(pence / 100);
}

export function formatDate(date: Date | string | null | undefined, timeZone = "Europe/London") {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(new Date(date));
}

export function formatDateLong(date: Date | string | null | undefined, timeZone = "Europe/London") {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(new Date(date));
}

export function formatTime(date: Date | string | null | undefined, timeZone = "Europe/London") {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(new Date(date));
}

export function formatDateTime(date: Date | string | null | undefined, timeZone = "Europe/London") {
  if (!date) return "—";
  return `${formatDateLong(date, timeZone)} · ${formatTime(date, timeZone)}`;
}

/** "3 days ago", "in 2 months" — used across activity feeds. */
export function formatRelative(date: Date | string | null | undefined) {
  if (!date) return "—";
  const target = new Date(date).getTime();
  const diffSeconds = Math.round((target - Date.now()) / 1000);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  const formatter = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
  for (const [unit, seconds] of units) {
    if (Math.abs(diffSeconds) >= seconds) {
      return formatter.format(Math.round(diffSeconds / seconds), unit);
    }
  }
  return formatter.format(diffSeconds, "second");
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unitIndex]}`;
}

export function formatPercent(value: number, fractionDigits = 1) {
  return `${value.toFixed(fractionDigits)}%`;
}

/** Turn an enum-ish constant into readable prose: PAST_DUE → Past due. */
export function humanise(value: string) {
  const spaced = value.replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function truncate(value: string, max: number) {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

/** Normalises user-pasted URLs so "acme.com" still becomes a working link. */
export function normaliseUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function hostnameOf(value: string) {
  try {
    return new URL(normaliseUrl(value)).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

/** Financial year the studio reports on — calendar year, kept as a function
 *  so a future switch to an April-to-April year is a one-line change. */
export function reportingYear(date: Date = new Date()) {
  return date.getUTCFullYear();
}

export function startOfYearUtc(year: number) {
  return new Date(Date.UTC(year, 0, 1, 0, 0, 0));
}

export function endOfYearUtc(year: number) {
  return new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0));
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function addYears(date: Date, years: number) {
  const next = new Date(date);
  next.setUTCFullYear(next.getUTCFullYear() + years);
  return next;
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Percentage change, or null when the comparison is meaningless.
 *
 * Returns null when both periods are zero — "0% versus last year" implies we
 * measured something and it held steady, when in fact there is nothing to
 * compare. Callers hide the delta rather than print a number they can't defend.
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? null : 100;
  return ((current - previous) / previous) * 100;
}

/**
 * A rate that is genuinely undefined when nothing has happened yet.
 * 0 of 0 is not 0% and it is certainly not 100% — it is "no data".
 */
export function rateOf(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

export function sum<T>(items: readonly T[], pick: (item: T) => number) {
  return items.reduce((total, item) => total + pick(item), 0);
}

export function groupBy<T, K extends string | number>(items: readonly T[], key: (item: T) => K) {
  return items.reduce<Record<K, T[]>>((acc, item) => {
    const group = key(item);
    (acc[group] ??= []).push(item);
    return acc;
  }, {} as Record<K, T[]>);
}
