import { useEffect, useState } from "react";
import type { ChatMsg, Scorecard } from "../types";
import KarenAvatar from "./KarenAvatar";

interface Props {
  card: Scorecard;
  transcript: ChatMsg[];
  onRetry: () => void;
  onNew: () => void;
  retrying: boolean;
  retryError: string | null;
}

const VERDICT_STYLE: Record<Scorecard["verdict"], { color: string; mood: "smile" | "unimpressed" | "outraged"; tilt: string }> = {
  Hired: { color: "#1f8a4c", mood: "smile", tilt: "" },
  Maybe: { color: "#c07a00", mood: "unimpressed", tilt: "" },
  "Not hired": { color: "#d8261b", mood: "outraged", tilt: "" },
  "Karen left the building": { color: "#6b1fa8", mood: "outraged", tilt: "" },
};

const SCORE_LABELS: [keyof Scorecard["scores"], string][] = [
  ["clarity", "Clarity"], ["relevance", "Relevance"], ["examples", "Examples"], ["confidence", "Confidence"], ["composure", "Composure"],
];

export default function Results({ card, transcript, onRetry, onNew, retrying, retryError }: Props) {
  const v = VERDICT_STYLE[card.verdict];
  const [shown, setShown] = useState(0);
  const [barsIn, setBarsIn] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setShown(card.overall); setBarsIn(true); return; }
    let raf = 0;
    const t0 = performance.now() + 500;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / 900));
      setShown(Math.round(card.overall * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const bars = setTimeout(() => setBarsIn(true), 350);
    return () => { cancelAnimationFrame(raf); clearTimeout(bars); };
  }, [card.overall]);

  const copy = async () => {
    const text = transcript.map((m) => `${m.role === "karen" ? "Karen" : "You"}: ${m.text}`).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      const ta = Object.assign(document.createElement("textarea"), { value: text });
      document.body.appendChild(ta);
      ta.select();
      setCopied(document.execCommand("copy") ? "yes" : "no");
      ta.remove();
    }
    setTimeout(() => setCopied(null), 2200);
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-10">
      <p className="font-form text-xs uppercase tracking-widest text-accent">Form HR-9 · Outcome of interview</p>
      <h1 className="font-display text-3xl font-bold sm:text-4xl">Your scorecard</h1>

      {/* verdict + overall */}
      <section className="mt-5 grid gap-4 rounded-3xl border-2 border-line bg-card p-5 shadow-sm sm:grid-cols-[1fr_auto] sm:p-8">
        <div className="flex flex-col items-center justify-center px-2 py-8 sm:items-start sm:pl-6">
          <div
            className={`stamp inline-block max-w-full rounded-xl border-[6px] border-double px-5 py-2 text-center font-display font-black uppercase tracking-wider ${card.verdict.length > 12 ? "text-2xl sm:text-4xl" : "text-3xl sm:text-5xl"}`}
            style={{ color: v.color, borderColor: v.color, mixBlendMode: "multiply" }}
            role="img"
            aria-label={`Verdict: ${card.verdict}`}
          >
            {card.verdict}
          </div>
        </div>
        <div className="text-center sm:text-right">
          <p className="font-form text-xs uppercase tracking-wider text-muted">Overall</p>
          <p className="font-display text-7xl font-black leading-none" style={{ color: v.color }} aria-label={`${card.overall} out of 100`}>{shown}<span className="text-2xl text-muted">/100</span></p>
        </div>

        <div className="space-y-3 sm:col-span-2">
          {SCORE_LABELS.map(([k, label]) => (
            <div key={k}>
              <div className="flex justify-between text-sm font-medium"><span>{label}</span><span className="font-form">{card.scores[k]}/10</span></div>
              <div className="mt-1 h-3 overflow-hidden rounded-full bg-paper" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={10} aria-valuenow={card.scores[k]}>
                <div className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-out" style={{ width: barsIn ? `${card.scores[k] * 10}%` : "0%" }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* strengths / improvements */}
      <section className="mt-4 grid gap-4 md:grid-cols-2">
        <ListCard title="What worked" tone="good" items={card.strengths} />
        <ListCard title="What to fix" tone="bad" items={card.improvements} />
      </section>

      {/* best answer / rewrite */}
      <section className="mt-4 grid gap-4 md:grid-cols-2">
        <article className="rounded-3xl border-2 border-line bg-card p-5 shadow-sm">
          <h2 className="font-display text-xl font-bold">Your best answer</h2>
          <p className="mt-2 text-sm font-medium italic">"{card.bestAnswer.question}"</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">{card.bestAnswer.why}</p>
        </article>
        <article className="rounded-3xl border-2 border-line bg-card p-5 shadow-sm">
          <h2 className="font-display text-xl font-bold">How to answer this better</h2>
          <p className="mt-2 text-sm font-medium italic">"{card.rewrite.question}"</p>
          <p className="mt-2 rounded-xl bg-paper p-3 text-sm leading-relaxed">{card.rewrite.betterAnswer}</p>
        </article>
      </section>

      {/* Karen's parting words */}
      <section className="mt-4 flex items-center gap-3 rounded-3xl border-2 border-line bg-card p-4 shadow-sm sm:gap-5 sm:p-5">
        <KarenAvatar mood={v.mood} className="h-24 w-24 shrink-0 rounded-3xl sm:h-32 sm:w-32" />
        <div className="relative rounded-2xl bg-accent-soft px-4 py-3 before:absolute before:-left-2 before:top-8 before:h-4 before:w-4 before:rotate-45 before:bg-accent-soft">
          <p className="font-form text-[10px] font-bold uppercase tracking-wider text-accent-dark">Karen's parting words</p>
          <p className="mt-1 font-display text-lg italic leading-snug">"{card.karenQuote}"</p>
        </div>
      </section>

      {retryError && <p role="alert" className="mt-4 rounded-xl border border-accent bg-accent-soft px-3 py-2 text-sm text-accent-dark">{retryError}</p>}

      <div className="mt-6 flex flex-wrap gap-3">
        <button onClick={onRetry} disabled={retrying} className="rounded-2xl bg-accent px-6 py-3 font-bold text-white shadow-[0_4px_0_var(--color-accent-dark)] active:translate-y-[3px] active:shadow-none enabled:hover:bg-accent-dark disabled:opacity-60">{retrying ? "Rebooking…" : "Try again (same setup)"}</button>
        <button onClick={onNew} className="rounded-2xl border-2 border-ink px-6 py-3 font-bold hover:bg-line/60">New interview</button>
        <button onClick={copy} className="rounded-2xl border-2 border-line bg-card px-6 py-3 font-medium hover:border-ink" aria-live="polite">{copied === "yes" ? "Copied ✓" : copied === "no" ? "Couldn't copy" : "Copy transcript"}</button>
      </div>
    </main>
  );
}

function ListCard({ title, tone, items }: { title: string; tone: "good" | "bad"; items: string[] }) {
  return (
    <article className="rounded-3xl border-2 border-line bg-card p-5 shadow-sm">
      <h2 className="font-display text-xl font-bold">{title}</h2>
      <ul className="mt-3 space-y-2">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2 text-sm leading-relaxed">
            <span aria-hidden className={`mt-0.5 font-bold ${tone === "good" ? "text-[#1f8a4c]" : "text-accent"}`}>{tone === "good" ? "✓" : "→"}</span>
            <span>{it}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
