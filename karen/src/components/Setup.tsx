import { useEffect, useState } from "react";
import { getHealth } from "../api";
import { recognitionSupported } from "../voice";
import { INTERVIEW_TYPES, LENGTH_LABEL, LEVELS, type Setup as SetupData } from "../types";
import KarenAvatar from "./KarenAvatar";

interface Props {
  value: SetupData;
  onChange: (s: SetupData) => void;
  onStart: () => void;
  starting: boolean;
  error: string | null;
}

export default function Setup({ value, onChange, onStart, starting, error }: Props) {
  const [touched, setTouched] = useState(false);
  const [health, setHealth] = useState<{ hasKey: boolean } | "down" | null>(null);
  const set = <K extends keyof SetupData>(k: K, v: SetupData[K]) => onChange({ ...value, [k]: v });
  const topicMissing = value.topic.trim().length === 0;
  const level = LEVELS[value.level - 1];

  useEffect(() => {
    getHealth().then(setHealth).catch(() => setHealth("down"));
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!topicMissing) onStart();
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <header className="mb-6 flex items-center gap-4">
        <KarenAvatar mood="unimpressed" className="h-24 w-24 shrink-0 rounded-3xl shadow-sm sm:h-28 sm:w-28" />
        <div>
          <p className="font-form text-xs uppercase tracking-widest text-accent">Form HR-7 · Candidate intake</p>
          <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">Karen Interviews You</h1>
          <p className="mt-1 text-sm text-muted">Real interview questions. Unreasonable interviewer. Honest scorecard.</p>
        </div>
      </header>

      {health === "down" && <Alert title="Can't reach the Karen server.">Make sure <code className="font-form">npm run dev</code> is running in your terminal.</Alert>}
      {health && health !== "down" && !health.hasKey && (
        <Alert title="Karen has no API key yet.">
          Copy <code className="font-form">.env.example</code> to <code className="font-form">.env</code> (PowerShell: <code className="font-form">Copy-Item .env.example .env</code>), paste your key after <code className="font-form">ANTHROPIC_API_KEY=</code>, then restart <code className="font-form">npm run dev</code>.
        </Alert>
      )}

      <form onSubmit={submit} noValidate className="rounded-3xl border-2 border-line bg-card p-5 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center justify-between border-b-2 border-ink pb-3">
          <h2 className="font-display text-2xl font-bold">Book your interview</h2>
          <span className="font-form text-[11px] uppercase tracking-wider text-muted">Fields marked * are mandatory</span>
        </div>

        <Field label="What's the interview for? *" htmlFor="topic" error={touched && topicMissing ? "Karen needs to know what she's wasting her time on." : undefined}>
          <input
            id="topic"
            className="field w-full py-2 text-lg"
            value={value.topic}
            maxLength={200}
            aria-invalid={touched && topicMissing}
            aria-describedby={touched && topicMissing ? "topic-err" : undefined}
            placeholder="e.g. Junior software developer at a startup"
            onChange={(e) => set("topic", e.target.value)}
            autoFocus
          />
          <p className="mt-1 text-xs text-muted">Try: "Part-time job at a coffee shop" · "Uni place for Computer Science"</p>
        </Field>

        <Field label="Interview type">
          <div role="radiogroup" aria-label="Interview type" className="flex flex-wrap gap-2">
            {INTERVIEW_TYPES.map((t) => (
              <Chip key={t} active={value.type === t} onClick={() => set("type", t)}>{t}</Chip>
            ))}
          </div>
        </Field>

        <Field label="Your name (optional)" htmlFor="name">
          <input id="name" className="field w-full py-2" maxLength={40} value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="Karen will get it wrong on purpose" autoComplete="given-name" />
        </Field>

        <Field label="Extra context (optional)" htmlFor="context">
          <textarea
            id="context"
            rows={4}
            maxLength={4000}
            className="w-full rounded-xl border-2 border-dashed border-line bg-paper/60 p-3 text-sm focus:border-solid focus:border-accent focus:outline-none"
            placeholder="CV highlights, the job description, anything you want Karen to grill you on."
            value={value.context}
            onChange={(e) => set("context", e.target.value)}
          />
        </Field>

        <Field label={`Karen level: ${value.level} of 5`} htmlFor="level">
          <input id="level" type="range" min={1} max={5} step={1} value={value.level} onChange={(e) => set("level", Number(e.target.value))} className="w-full" aria-valuetext={level.name} />
          <div className="mt-1 flex justify-between font-form text-[10px] uppercase text-muted"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div>
          <p className="mt-2 rounded-xl bg-accent-soft px-3 py-2 text-sm"><strong className="text-accent-dark">{level.name}.</strong> {level.blurb}</p>
        </Field>

        <div className="grid gap-x-8 sm:grid-cols-2">
          <Field label="Length">
            <Segmented
              value={value.length}
              onChange={(v) => set("length", v)}
              options={(Object.keys(LENGTH_LABEL) as (keyof typeof LENGTH_LABEL)[]).map((k) => ({ value: k, label: LENGTH_LABEL[k] }))}
              stack
            />
          </Field>
          <Field label="Mode">
            <Segmented
              value={value.mode}
              onChange={(v) => set("mode", v)}
              options={[{ value: "text", label: "Text only" }, { value: "voice", label: "Voice" }]}
              stack
            />
            {value.mode === "voice" && !recognitionSupported() && (
              <p className="mt-2 text-xs text-muted">Voice input needs Chrome or Edge. Karen can still talk, and you can type your answers.</p>
            )}
          </Field>
        </div>

        {error && <p role="alert" className="mb-4 rounded-xl border border-accent bg-accent-soft px-3 py-2 text-sm text-accent-dark">{error}</p>}

        <button
          type="submit"
          disabled={starting}
          className="w-full rounded-2xl bg-accent px-6 py-4 text-lg font-bold text-white shadow-[0_4px_0_var(--color-accent-dark)] transition active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-accent-dark)] enabled:hover:bg-accent-dark disabled:opacity-60"
        >
          {starting ? "Karen is finding her glasses…" : "Start interview"}
        </button>
        <p className="mt-3 text-center text-xs text-muted">Karen is fictional and AI-generated. Practice answers are sent to Anthropic's API to generate her replies.</p>
      </form>
    </main>
  );
}

function Alert({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="alert" className="mb-5 rounded-2xl border-2 border-accent bg-accent-soft px-4 py-3 text-sm">
      <strong className="text-accent-dark">{title}</strong> {children}
    </div>
  );
}

function Field({ label, htmlFor, error, children }: { label: string; htmlFor?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <label htmlFor={htmlFor} className="mb-1 block font-form text-xs font-bold uppercase tracking-wider text-ink">{label}</label>
      {children}
      {error && <p id="topic-err" role="alert" className="mt-1 text-sm font-medium text-accent">{error}</p>}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onClick}
      className={`rounded-full border-2 px-4 py-1.5 text-sm font-medium transition ${active ? "border-accent bg-accent text-white" : "border-line bg-paper hover:border-ink"}`}>
      {children}
    </button>
  );
}

function Segmented<T extends string>({ value, onChange, options, stack }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; stack?: boolean }) {
  return (
    <div role="radiogroup" className={`flex ${stack ? "flex-col sm:flex-row" : ""} overflow-hidden rounded-xl border-2 border-line`}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`flex-1 px-3 py-2 text-sm font-medium transition ${value === o.value ? "bg-ink text-white" : "bg-paper hover:bg-line/60"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
