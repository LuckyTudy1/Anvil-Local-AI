import { useCallback, useEffect, useRef, useState } from "react";

// ---------------------------------------------------------------------------
// Speech-to-text (Web Speech API: Chrome, Edge, Safari. Not Firefox.)
// ---------------------------------------------------------------------------

interface RecognitionResultLike { isFinal: boolean; 0: { transcript: string } }
interface RecognitionEventLike { results: ArrayLike<RecognitionResultLike> }
interface RecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: RecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type RecognitionCtor = new () => RecognitionLike;

const getCtor = (): RecognitionCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};

export const recognitionSupported = () => typeof window !== "undefined" && getCtor() !== null;

const MIC_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in the address bar, or type instead.",
  "service-not-allowed": "Microphone access is blocked. Allow it in the address bar, or type instead.",
  "audio-capture": "No microphone found.",
  network: "Speech recognition needs an internet connection.",
};

export function useRecognizer(onTranscript: (text: string, final: boolean) => void, onEnd: (finalText: string) => void) {
  const supported = recognitionSupported();
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const rec = useRef<RecognitionLike | null>(null);
  const transcript = useRef("");
  const cbs = useRef({ onTranscript, onEnd });
  cbs.current = { onTranscript, onEnd };

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || rec.current) return;
    setMicError(null);
    transcript.current = "";
    const r = new Ctor();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let text = "";
      let final = true;
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (!e.results[i].isFinal) final = false;
      }
      transcript.current = text.trim();
      cbs.current.onTranscript(transcript.current, final);
    };
    r.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") setMicError(MIC_ERRORS[e.error] ?? `Microphone problem (${e.error}).`);
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
      cbs.current.onEnd(transcript.current);
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
    }
  }, []);

  const stop = useCallback(() => rec.current?.stop(), []);
  useEffect(() => () => rec.current?.abort(), []);

  return { supported, listening, micError, start, stop };
}

// ---------------------------------------------------------------------------
// Text-to-speech (speechSynthesis)
// ---------------------------------------------------------------------------

export const synthesisSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

// Common English female voices across Windows, macOS, Chrome and Android, best first.
const PREFERRED = [/aria/i, /jenny/i, /zira/i, /google uk english female/i, /samantha/i, /karen/i, /serena/i, /moira/i, /tessa/i, /fiona/i, /victoria/i, /susan/i, /hazel/i, /female/i];

export function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const en = voices.filter((v) => /^en[-_]/i.test(v.lang) || v.lang.toLowerCase() === "en");
  if (!en.length) return null;
  for (const re of PREFERRED) {
    const hit = en.find((v) => re.test(v.name));
    if (hit) return hit;
  }
  return en.find((v) => v.default) ?? en[0];
}

/**
 * Speaks a streaming reply sentence by sentence, so Karen starts talking
 * before the reply has finished arriving.
 */
export function useSpeaker(enabled: boolean) {
  const supported = synthesisSupported();
  const [speaking, setSpeaking] = useState(false);
  const voice = useRef<SpeechSynthesisVoice | null>(null);
  const buffer = useRef("");
  const pending = useRef(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!supported) return;
    const load = () => (voice.current = pickVoice(speechSynthesis.getVoices()));
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      speechSynthesis.removeEventListener("voiceschanged", load);
      speechSynthesis.cancel();
    };
  }, [supported]);

  const say = useCallback((text: string) => {
    const t = text.replace(/[*_#`]/g, "").trim();
    if (!t || !enabledRef.current) return;
    const u = new SpeechSynthesisUtterance(t);
    if (voice.current) { u.voice = voice.current; u.lang = voice.current.lang; }
    u.rate = 1.05;
    u.pitch = 1.1;
    pending.current++;
    setSpeaking(true);
    const done = () => { pending.current = Math.max(0, pending.current - 1); if (pending.current === 0) setSpeaking(false); };
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  }, []);

  const cancel = useCallback(() => {
    buffer.current = "";
    pending.current = 0;
    setSpeaking(false);
    if (synthesisSupported()) speechSynthesis.cancel();
  }, []);

  const feed = useCallback((delta: string) => {
    if (!supported || !enabledRef.current) return;
    buffer.current += delta;
    // A sentence is "complete" only once whitespace follows its punctuation.
    for (;;) {
      const m = /^([\s\S]*?[.!?…]["')\]]*)\s+/.exec(buffer.current);
      if (!m) break;
      say(m[1]);
      buffer.current = buffer.current.slice(m[0].length);
    }
  }, [supported, say]);

  const flush = useCallback(() => {
    if (!supported) return;
    say(buffer.current);
    buffer.current = "";
  }, [supported, say]);

  // Muting / switching voice off mid-sentence should silence her right away.
  useEffect(() => { if (!enabled) cancel(); }, [enabled, cancel]);

  return { supported, speaking, feed, flush, cancel };
}
