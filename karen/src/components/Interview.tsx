import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, endInterview, streamMessage } from "../api";
import { synthesisSupported, useRecognizer, useSpeaker } from "../voice";
import type { ChatMsg, KarenState, Scorecard, Setup } from "../types";
import KarenAvatar from "./KarenAvatar";

interface Props {
  sessionId: string;
  setup: Setup;
  totalQuestions: number;
  initialState: KarenState;
  onFinished: (card: Scorecard, transcript: ChatMsg[], state: KarenState) => void;
  onQuit: () => void;
}

const EVENTS = [
  "Karen is checking her phone…",
  "Karen sighs loudly.",
  "Karen asks for the manager of the interview room.",
  "Karen taps her pen. Twice. Pointedly.",
  "Karen glares at the thermostat.",
  "Karen takes a very long sip of coffee.",
  "Karen writes something down. You can't see what.",
  "Karen mutters something about \"people these days\".",
];

type Payload = { action: "begin" | "answer" | "repeat"; text?: string };

export default function Interview({ sessionId, setup, totalQuestions, initialState, onFinished, onQuit }: Props) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [state, setState] = useState<KarenState>(initialState);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [voiceOn, setVoiceOn] = useState(setup.mode === "voice");
  const [muted, setMuted] = useState(false);
  const [autoSend, setAutoSend] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  const idRef = useRef(0);
  const busy = useRef(false);
  const startedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastPayload = useRef<Payload | null>(null);
  const turnsSinceEvent = useRef(0);
  const msgsRef = useRef<ChatMsg[]>([]);
  msgsRef.current = msgs;
  const stateRef = useRef(state);
  stateRef.current = state;
  const scroller = useRef<HTMLDivElement>(null);

  const speaker = useSpeaker(voiceOn && !muted);
  const speakerRef = useRef(speaker);
  speakerRef.current = speaker;
  const draftBase = useRef("");

  const walkedOut = state.done && state.patience <= 0;
  const over = state.done;
  const talking = streaming || speaker.speaking;
  const canType = !streaming && !over && !finishing;

  // --- one Karen turn -------------------------------------------------------
  const runTurn = useCallback(async (payload: Payload) => {
    if (busy.current) return;
    busy.current = true;
    lastPayload.current = payload;
    setError(null);
    setStreaming(true);
    const karenId = ++idRef.current;
    setMsgs((m) => [...m, { id: karenId, role: "karen", text: "" }]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    speakerRef.current.cancel();

    try {
      await streamMessage({ sessionId, ...payload }, {
        onText: (d) => {
          setMsgs((m) => m.map((x) => (x.id === karenId ? { ...x, text: x.text + d } : x)));
          speakerRef.current.feed(d);
        },
        onState: (s) => setState(s),
      }, ctrl.signal);
      speakerRef.current.flush();

      // Random flavour text (level 3+, never more than one per 3 turns, never on the first or last).
      turnsSinceEvent.current++;
      if (setup.level >= 3 && turnsSinceEvent.current >= 3 && !stateRef.current.done && Math.random() < 0.55) {
        turnsSinceEvent.current = 0;
        const text = EVENTS[Math.floor(Math.random() * EVENTS.length)];
        setTimeout(() => setMsgs((m) => [...m, { id: ++idRef.current, role: "event", text }]), 900);
      }
    } catch (e) {
      speakerRef.current.cancel();
      // Drop the half-written bubble; the server never saved that turn, so a retry is clean.
      setMsgs((m) => m.filter((x) => x.id !== karenId));
      if (ctrl.signal.aborted) return;
      const err = e instanceof ApiError ? e : new ApiError("Karen's connection dropped.", "DROPPED");
      setError({ message: err.message, code: err.code });
    } finally {
      busy.current = false;
      setStreaming(false);
    }
  }, [sessionId, setup.level]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void runTurn({ action: "begin" });
    return () => abortRef.current?.abort();
  }, [runTurn]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs, error, over]);

  const send = useCallback((text: string, action: "answer" | "repeat" = "answer") => {
    const t = text.trim();
    if (!t || busy.current || stateRef.current.done) return;
    setMsgs((m) => [...m, { id: ++idRef.current, role: "user", text: t }]);
    setDraft("");
    void runTurn({ action, text: t });
  }, [runTurn]);

  const retry = () => lastPayload.current && void runTurn(lastPayload.current);
  const repeat = () => send("Sorry, could you repeat that?", "repeat");

  // --- voice input ----------------------------------------------------------
  const mic = useRecognizer(
    (text) => setDraft((draftBase.current ? draftBase.current + " " : "") + text),
    (finalText) => {
      if (autoSend && finalText) send((draftBase.current ? draftBase.current + " " : "") + finalText);
    },
  );
  const pressMic = () => {
    if (!canType || mic.listening) return;
    speakerRef.current.cancel(); // don't let Karen talk over you (or into the mic)
    draftBase.current = draft.trim();
    mic.start();
  };

  // --- finishing ------------------------------------------------------------
  const finish = useCallback(async () => {
    abortRef.current?.abort();
    speakerRef.current.cancel();
    setFinishing(true);
    setFinishError(null);
    try {
      const card = await endInterview(sessionId);
      onFinished(card, msgsRef.current.filter((m) => m.role !== "event" && m.text), stateRef.current);
    } catch (e) {
      setFinishError(e instanceof Error ? e.message : "Couldn't get your scorecard.");
      setFinishing(false);
    }
  }, [sessionId, onFinished]);

  const hasAnswered = msgs.some((m) => m.role === "user");
  const qNum = Math.min(state.questionNumber, totalQuestions);
  const lastKarenIdx = msgs.map((m) => m.role).lastIndexOf("karen");

  return (
    <div className="mx-auto flex h-dvh max-w-6xl flex-col gap-3 p-3 lg:grid lg:grid-cols-[340px_1fr] lg:gap-5 lg:p-5">
      {/* ---------- Karen's side ---------- */}
      <aside className="shrink-0 rounded-3xl border-2 border-line bg-card p-3 shadow-sm lg:flex lg:flex-col lg:p-4">
        <div className="flex items-center gap-3 lg:flex-col lg:items-stretch">
          <div className="relative aspect-[240/280] w-[84px] shrink-0 overflow-hidden rounded-3xl bg-[#f1e6d4] lg:w-full lg:max-w-[260px] lg:self-center">
            {walkedOut && (
              <p className="absolute inset-0 flex items-center justify-center p-2 text-center" aria-hidden>
                <span className="-rotate-6 rounded bg-yellow-100 px-2 py-1 font-form text-[9px] font-bold uppercase leading-tight shadow lg:text-sm">Back in 5 minutes*<br /><span className="font-normal normal-case text-muted">*never</span></span>
              </p>
            )}
            <KarenAvatar mood={walkedOut ? "outraged" : state.mood} talking={talking && !walkedOut} walkedOut={walkedOut} className="h-full w-full" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between">
              <p className="font-display text-lg font-bold">Karen</p>
              <p className="font-form text-xs font-bold uppercase tracking-wider text-muted" aria-live="polite">Question {qNum} of {totalQuestions}</p>
            </div>
            <PatienceMeter value={state.patience} />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 lg:mt-4">
          <button onClick={repeat} disabled={streaming || over || finishing || lastKarenIdx === -1} className="rounded-xl border-2 border-line bg-paper px-3 py-1.5 text-sm font-medium hover:border-ink disabled:opacity-40">Repeat that</button>
          <button onClick={() => { if (!hasAnswered || over || confirm("End the interview now and get your scorecard?")) void finish(); }} disabled={finishing} className="rounded-xl border-2 border-accent px-3 py-1.5 text-sm font-bold text-accent hover:bg-accent-soft disabled:opacity-40">End interview</button>
          <span className="flex-1" />
          {(synthesisSupported() || mic.supported) && (
            <>
              <button onClick={() => { if (voiceOn) mic.stop(); setVoiceOn((v) => !v); }} aria-pressed={voiceOn} title="Karen speaks her replies out loud" className={`rounded-xl border-2 px-2.5 py-1.5 text-sm ${voiceOn ? "border-ink bg-ink text-white" : "border-line bg-paper"}`}>🎙 Voice {voiceOn ? "on" : "off"}</button>
              {voiceOn && synthesisSupported() && <button onClick={() => setMuted((v) => !v)} aria-pressed={muted} aria-label={muted ? "Unmute Karen" : "Mute Karen"} className="rounded-xl border-2 border-line bg-paper px-2.5 py-1.5 text-sm hover:border-ink">{muted ? "🔇" : "🔊"}</button>}
            </>
          )}
        </div>
        <p className="mt-2 hidden font-form text-[11px] uppercase tracking-wider text-muted lg:block">{setup.type} · {setup.topic}</p>
      </aside>

      {/* ---------- Conversation ---------- */}
      <section className="flex min-h-0 flex-1 flex-col rounded-3xl border-2 border-line bg-card shadow-sm">
        <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-live="polite" aria-label="Interview transcript">
          {msgs.map((m, i) =>
            m.role === "event" ? (
              <p key={m.id} className="rise text-center text-sm italic text-muted">{m.text}</p>
            ) : m.role === "karen" ? (
              <div key={m.id} className="rise flex">
                <div className={`max-w-[88%] rounded-2xl rounded-bl-md bg-accent-soft px-4 py-2.5 text-[15px] leading-relaxed ${streaming && i === msgs.length - 1 ? "caret" : ""}`}>
                  <span className="mb-0.5 block font-form text-[10px] font-bold uppercase tracking-wider text-accent-dark">Karen</span>
                  {m.text || <span className="text-muted">Karen is adjusting her glasses…</span>}
                </div>
              </div>
            ) : (
              <div key={m.id} className="rise flex justify-end">
                <div className="max-w-[88%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] leading-relaxed text-white">{m.text}</div>
              </div>
            ),
          )}

          {error && (
            <div role="alert" className="rise rounded-2xl border-2 border-accent bg-white p-3 text-sm">
              <p className="font-bold text-accent-dark">{error.code === "DROPPED" || error.code === "NETWORK" ? "Karen's connection dropped." : "Karen hit a problem."}</p>
              <p className="mt-0.5 text-muted">{error.message}</p>
              {error.code !== "BAD_API_KEY" && error.code !== "NO_API_KEY" && (
                <button onClick={retry} className="mt-2 rounded-lg bg-accent px-3 py-1.5 font-bold text-white hover:bg-accent-dark">Retry</button>
              )}
            </div>
          )}

          {over && !finishing && (walkedOut ? <StormOut onContinue={finish} /> : <Wrapped onContinue={finish} />)}
          {finishing && <p className="rise text-center text-sm text-muted">The coach is marking your form…</p>}
          {finishError && (
            <div role="alert" className="rounded-2xl border-2 border-accent p-3 text-sm">
              <p className="font-bold text-accent-dark">Couldn't get your scorecard.</p>
              <p className="text-muted">{finishError}</p>
              <button onClick={finish} className="mt-2 rounded-lg bg-accent px-3 py-1.5 font-bold text-white">Try again</button>
              <button onClick={onQuit} className="ml-2 rounded-lg border-2 border-line px-3 py-1.5 font-medium">Leave</button>
            </div>
          )}
        </div>

        {/* ---------- Input ---------- */}
        <form
          onSubmit={(e) => { e.preventDefault(); send(draft); }}
          className="border-t-2 border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          {voiceOn && !mic.supported && (
            <p className="mb-2 text-xs text-muted">Voice needs Chrome or Edge, so the mic is hidden. You can type your answers.</p>
          )}
          {mic.micError && <p role="alert" className="mb-2 text-xs font-medium text-accent-dark">{mic.micError}</p>}
          <div className="flex items-end gap-2">
            {mic.supported && voiceOn && (
              <button
                type="button"
                aria-label="Hold to talk"
                disabled={!canType}
                onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); pressMic(); }}
                onPointerUp={mic.stop}
                onPointerCancel={mic.stop}
                onKeyDown={(e) => { if (e.key === " " && !e.repeat) { e.preventDefault(); pressMic(); } }}
                onKeyUp={(e) => { if (e.key === " ") mic.stop(); }}
                onContextMenu={(e) => e.preventDefault()}
                className={`touch-none select-none rounded-2xl px-4 py-3 text-sm font-bold transition disabled:opacity-40 ${mic.listening ? "listening bg-accent text-white" : "border-2 border-ink bg-paper hover:bg-line/60"}`}
              >
                {mic.listening ? "● Listening…" : "🎤 Hold to talk"}
              </button>
            )}
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }}
              disabled={!canType}
              rows={2}
              maxLength={2000}
              aria-label="Your answer"
              placeholder={over ? "The interview is over." : streaming ? "Karen is talking. Wait your turn…" : mic.listening ? "Listening…" : "Type your answer (Enter to send)"}
              className="min-h-[3rem] flex-1 resize-none rounded-2xl border-2 border-line bg-paper px-3 py-2 text-[15px] focus:border-accent focus:outline-none disabled:opacity-60"
            />
            <button type="submit" disabled={!canType || !draft.trim()} className="rounded-2xl bg-accent px-5 py-3 font-bold text-white shadow-[0_3px_0_var(--color-accent-dark)] transition active:translate-y-[2px] active:shadow-none disabled:opacity-40 disabled:shadow-none">Send</button>
          </div>
          {mic.supported && voiceOn && (
            <label className="mt-2 flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} className="accent-accent" /> Send automatically when I let go
            </label>
          )}
        </form>
      </section>
    </div>
  );
}

function PatienceMeter({ value }: { value: number }) {
  const color = value > 60 ? "#2f9e5b" : value > 30 ? "#e0a21a" : "#d8261b";
  const label = value > 60 ? "Tolerating you" : value > 30 ? "Running thin" : value > 0 ? "About to leave a review" : "Gone";
  return (
    <div className="mt-1.5">
      <div className="flex justify-between font-form text-[10px] font-bold uppercase tracking-wider text-muted">
        <span>Patience</span><span>{value}/100 · {label}</span>
      </div>
      <div className="mt-1 h-3.5 overflow-hidden rounded-full border-2 border-ink bg-paper" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label="Karen's patience">
        <div className="h-full rounded-full transition-all duration-700 ease-out" style={{ width: `${value}%`, background: color }} />
      </div>
    </div>
  );
}

function StormOut({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="slam mx-auto max-w-sm rounded-2xl border-2 border-dashed border-accent bg-white p-5 text-center">
      <p className="text-4xl" aria-hidden>🚪💨</p>
      <h3 className="mt-1 font-display text-xl font-bold text-accent-dark">Karen has left the building</h3>
      <p className="mt-1 text-sm text-muted">Her coffee is still warm. She has gone to speak to the manager of the universe.</p>
      <button onClick={onContinue} className="mt-3 rounded-xl bg-accent px-5 py-2.5 font-bold text-white hover:bg-accent-dark">See the damage</button>
    </div>
  );
}

function Wrapped({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="slam mx-auto max-w-sm rounded-2xl border-2 border-line bg-paper p-5 text-center">
      <h3 className="font-display text-xl font-bold">Interview complete</h3>
      <p className="mt-1 text-sm text-muted">Karen has stamped something. You'll want to see what.</p>
      <button onClick={onContinue} className="mt-3 rounded-xl bg-accent px-5 py-2.5 font-bold text-white hover:bg-accent-dark">See my scorecard</button>
    </div>
  );
}
