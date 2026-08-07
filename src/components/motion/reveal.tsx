"use client";

import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Scroll choreography.
 *
 * Deliberately not Framer Motion: these are one-shot entrance transitions on
 * static content, and an IntersectionObserver with a CSS transition does the
 * job in a fraction of the JavaScript. Framer is reserved for the interactive
 * surfaces — the booking calendar and the admin console — where it earns its
 * weight.
 *
 * Everything degrades to fully visible when JavaScript or motion is off.
 */

export function Reveal({
  children,
  delay = 0,
  as: Tag = "div",
  className,
  once = true,
  amount = 0.15,
}: {
  children: ReactNode;
  delay?: number;
  as?: ElementType;
  className?: string;
  once?: boolean;
  amount?: number;
}) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          if (once) observer.disconnect();
        } else if (!once) {
          setShown(false);
        }
      },
      { threshold: amount, rootMargin: "0px 0px -8% 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [once, amount]);

  return (
    <Tag
      ref={ref}
      data-shown={shown}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn("reveal", className)}
    >
      {children}
    </Tag>
  );
}

/**
 * Reveals children in sequence. Takes the stagger interval rather than
 * per-child delays so a list can grow without anyone remembering to renumber.
 */
export function RevealGroup({
  children,
  stagger = 90,
  className,
  as: Tag = "div",
}: {
  children: ReactNode[];
  stagger?: number;
  className?: string;
  as?: ElementType;
}) {
  return (
    <Tag className={className}>
      {children.map((child, index) => (
        <Reveal key={index} delay={index * stagger}>
          {child}
        </Reveal>
      ))}
    </Tag>
  );
}

/**
 * Line-by-line rise for display headings. Splits on an explicit array of lines
 * rather than on words, so the typographic line breaks stay art-directed
 * instead of being decided by the viewport.
 */
export function RevealLines({
  lines,
  className,
  lineClassName,
  delay = 0,
  stagger = 110,
}: {
  lines: ReactNode[];
  className?: string;
  lineClassName?: string;
  delay?: number;
  stagger?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <span ref={ref} className={cn("block", className)}>
      {lines.map((line, index) => (
        <span key={index} className="block overflow-hidden">
          <span
            className={cn(
              "block will-change-transform",
              "transition-[transform,opacity] duration-[1100ms] ease-[cubic-bezier(0.16,1,0.3,1)]",
              shown ? "translate-y-0 opacity-100" : "translate-y-[105%] opacity-0",
              lineClassName,
            )}
            style={{ transitionDelay: `${delay + index * stagger}ms` }}
          >
            {line}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Counts a number up when it scrolls into view. Respects reduced motion. */
export function CountUp({
  to,
  duration = 1600,
  prefix = "",
  suffix = "",
  decimals = 0,
  className,
}: {
  to: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const reduced =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setValue(to);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();

        const start = performance.now();
        let frame = 0;
        const tick = (now: number) => {
          const progress = Math.min((now - start) / duration, 1);
          // Ease-out expo — fast, then settles rather than stopping dead.
          const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
          setValue(to * eased);
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
      },
      { threshold: 0.5 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [to, duration]);

  return (
    <span ref={ref} className={className}>
      {prefix}
      {value.toFixed(decimals)}
      {suffix}
    </span>
  );
}
