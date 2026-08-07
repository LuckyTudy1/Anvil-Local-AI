"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

const STORAGE_KEY = "halden-theme";

export type Theme = "light" | "dark" | "system";

/**
 * Applies the stored theme before first paint. Without this the page flashes
 * paper-white on the way to ink, which on a site this dark-heavy is jarring.
 * It has to be an inline script — a React effect runs far too late.
 */
export function ThemeScript() {
  const script = `(function(){try{var s=localStorage.getItem("${STORAGE_KEY}");var d=s==="dark"||((!s||s==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

function applyTheme(theme: Theme) {
  const dark =
    theme === "dark" ||
    (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>("system");

  useEffect(() => {
    const stored = (localStorage.getItem(STORAGE_KEY) as Theme | null) ?? "system";
    setThemeState(stored);

    // Follow the OS while the user hasn't made an explicit choice.
    const media = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if ((localStorage.getItem(STORAGE_KEY) ?? "system") === "system") applyTheme("system");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const setTheme = (next: Theme) => {
    setThemeState(next);
    localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
  };

  return { theme, setTheme };
}

/**
 * The toggle. Two glyphs drawn from the identity rather than a sun and a moon:
 * a filled beam and an outlined one — paper and ink.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const cycle = () => {
    const order: Theme[] = ["light", "dark", "system"];
    setTheme(order[(order.indexOf(theme) + 1) % order.length]!);
  };

  const labels: Record<Theme, string> = {
    light: "Light",
    dark: "Dark",
    system: "Auto",
  };

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={`Theme: ${labels[theme]}. Click to change.`}
      title={`Theme: ${labels[theme]}`}
      className={cn(
        "group flex h-8 items-center gap-2 border border-line-strong px-2.5 transition-colors duration-300 hover:border-ink",
        className,
      )}
    >
      <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden>
        <rect x="0.5" y="0.5" width="15" height="15" className="fill-none stroke-current" strokeWidth="1" />
        {/* Fills from the left as the theme darkens — a paper/ink slider. */}
        <rect
          x="0.5"
          y="0.5"
          height="15"
          width={mounted ? (theme === "dark" ? 15 : theme === "system" ? 7.5 : 0) : 0}
          className="fill-current transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
        />
      </svg>
      <span className="label text-[0.5625rem] group-hover:text-ink">
        {mounted ? labels[theme] : "Theme"}
      </span>
    </button>
  );
}
