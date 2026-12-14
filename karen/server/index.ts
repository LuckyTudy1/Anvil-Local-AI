import "dotenv/config";
import { randomUUID } from "node:crypto";
import express, { type Request, type Response } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import {
  BEGIN_TEXT, StartSchema, StateStripper, ScorecardSchema, buildCoachPrompt, buildKarenPrompt,
  extractJson, initialState, parseState, totalQuestions,
  type KarenState, type Scorecard, type Setup,
} from "./karen.ts";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT) || 8787;
const MODEL = () => process.env.KAREN_MODEL?.trim() || "claude-sonnet-5-5";
const TURN_MAX_TOKENS = Number(process.env.KAREN_MAX_TOKENS) || 400;
const SCORECARD_MAX_TOKENS = Number(process.env.KAREN_SCORECARD_MAX_TOKENS) || 1500;

const hasCredentials = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());

function banner(lines: string[]) {
  const bar = "=".repeat(68);
  console.error(`\n${bar}\n${lines.join("\n")}\n${bar}\n`);
}

if (!hasCredentials()) {
  banner([
    "  KAREN CAN'T WORK YET: ANTHROPIC_API_KEY is not set.",
    "  1. Copy .env.example to .env     (PowerShell: Copy-Item .env.example .env)",
    "  2. Open .env and paste your key after ANTHROPIC_API_KEY=",
    "  3. Restart `npm run dev`",
    "  The server will still start so you can see this message in the UI too.",
  ]);
}

/**
 * Sonnet 5.5 thinks by default, and thinking tokens count against max_tokens -
 * a 400-token cap would be eaten before Karen says a word. `between_tools`
 * is its "no thinking" setting. Other models: leave their defaults alone
 * (raise KAREN_MAX_TOKENS if you swap to one that always thinks).
 */
function modelOptions(effort: "medium" | "high") {
  if (!/sonnet-5-5/.test(MODEL())) return {};
  return { thinking: { type: "between_tools" as const }, output_config: { effort } };
}

let _client: Anthropic | null = null;
const client = () => (_client ??= new Anthropic({ maxRetries: 2 }));

// ---------------------------------------------------------------------------
// Sessions (in memory)
// ---------------------------------------------------------------------------

interface Session {
  setup: Setup;
  system: string;
  total: number;
  /** Raw messages exactly as sent to the API (assistant turns keep their <state> block). */
  history: Anthropic.MessageParam[];
  state: KarenState;
  busy: boolean;
  ended: boolean;
  lastUsed: number;
  scorecard?: Scorecard;
}
const sessions = new Map<string, Session>();
const MAX_SESSIONS = 500;
const SESSION_TTL_MS = 3 * 60 * 60 * 1000;

setInterval(() => {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, s] of sessions) if (s.lastUsed < cutoff) sessions.delete(id);
}, 10 * 60 * 1000).unref();

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

type ErrorCode = "NO_API_KEY" | "BAD_API_KEY" | "RATE_LIMIT" | "OVERLOADED" | "REFUSED" | "NETWORK" | "BAD_REQUEST" | "NOT_FOUND" | "BUSY" | "ENDED" | "INTERNAL";

class HttpError extends Error {
  constructor(public status: number, public code: ErrorCode, message: string) {
    super(message);
  }
}

function describe(err: unknown): { status: number; code: ErrorCode; message: string } {
  if (err instanceof HttpError) return { status: err.status, code: err.code, message: err.message };
  if (err instanceof z.ZodError) return { status: 400, code: "BAD_REQUEST", message: err.issues[0]?.message ?? "Invalid request." };
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return { status: 502, code: "BAD_API_KEY", message: "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in .env." };
  if (err instanceof Anthropic.NotFoundError)
    return { status: 502, code: "BAD_REQUEST", message: `Model "${MODEL()}" was not found. Check KAREN_MODEL in .env.` };
  if (err instanceof Anthropic.RateLimitError)
    return { status: 429, code: "RATE_LIMIT", message: "Anthropic is rate-limiting this key. Give it a moment and retry." };
  if (err instanceof Anthropic.APIConnectionError)
    return { status: 502, code: "NETWORK", message: "Couldn't reach the Anthropic API." };
  if (err instanceof Anthropic.APIError)
    return { status: err.status && err.status >= 500 ? 502 : 500, code: err.status === 529 ? "OVERLOADED" : "INTERNAL", message: `Anthropic API error${err.status ? ` (${err.status})` : ""}: ${err.message}` };
  return { status: 500, code: "INTERNAL", message: err instanceof Error ? err.message : "Something went wrong." };
}

/** One readable line for expected failures; full stack only for genuine bugs. */
function logError(where: string, e: { code: ErrorCode; message: string }, err: unknown) {
  console.error(`[${where}] ${e.code}: ${e.message}`);
  if (e.code === "INTERNAL" && !(err instanceof Anthropic.APIError)) console.error(err);
}

function requireCredentials() {
  if (!hasCredentials())
    throw new HttpError(503, "NO_API_KEY", "The server has no ANTHROPIC_API_KEY. Copy .env.example to .env, add your key, and restart.");
}

function getSession(id: unknown): Session {
  const s = typeof id === "string" ? sessions.get(id) : undefined;
  if (!s) throw new HttpError(404, "NOT_FOUND", "That interview session has expired. Start a new one.");
  s.lastUsed = Date.now();
  return s;
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, hasKey: hasCredentials(), model: MODEL() });
});

app.post("/api/interview/start", (req, res) => {
  try {
    requireCredentials();
    if (sessions.size >= MAX_SESSIONS) throw new HttpError(503, "BUSY", "Too many interviews in progress. Try again shortly.");
    const setup = StartSchema.parse(req.body);
    const sessionId = randomUUID();
    sessions.set(sessionId, {
      setup,
      system: buildKarenPrompt(setup),
      total: totalQuestions(setup),
      history: [],
      state: initialState(),
      busy: false,
      ended: false,
      lastUsed: Date.now(),
    });
    res.json({ sessionId, totalQuestions: totalQuestions(setup), state: initialState() });
  } catch (err) {
    const e = describe(err);
    if (e.status >= 500) logError("start", e, err);
    res.status(e.status).json({ error: e.message, code: e.code });
  }
});

const MessageSchema = z.object({
  sessionId: z.string(),
  text: z.string().trim().max(2000, "That answer is too long (2000 characters max).").optional(),
  action: z.enum(["begin", "answer", "repeat"]).default("answer"),
});

const sse = (res: Response, event: string, data: unknown) => {
  if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};

app.post("/api/interview/message", async (req: Request, res: Response) => {
  let session: Session | undefined;
  let streaming = false;
  let finished = false;
  let upstream: ReturnType<Anthropic["messages"]["stream"]> | undefined;

  try {
    requireCredentials();
    const body = MessageSchema.parse(req.body);
    session = getSession(body.sessionId);
    if (session.ended) throw new HttpError(409, "ENDED", "This interview is over.");
    if (session.busy) throw new HttpError(409, "BUSY", "Karen is still talking. Wait your turn.");

    let userText: string;
    if (body.action === "begin") {
      if (session.history.length > 0) throw new HttpError(409, "BUSY", "The interview has already started.");
      userText = BEGIN_TEXT;
    } else {
      userText = body.text ?? "";
      if (!userText) throw new HttpError(400, "BAD_REQUEST", "Say something first.");
    }

    session.busy = true;
    const s = session;
    const messages: Anthropic.MessageParam[] = [...s.history, { role: "user", content: userText }];

    res.status(200).set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    streaming = true;

    const stripper = new StateStripper();
    upstream = client().messages.stream({
      model: MODEL(),
      max_tokens: TURN_MAX_TOKENS,
      system: s.system,
      messages,
      ...modelOptions("medium"),
    });

    // Browser went away (tab closed, Stop pressed): stop paying for tokens.
    res.on("close", () => {
      if (!finished) upstream?.abort();
    });

    upstream.on("text", (delta: string) => {
      const visible = stripper.push(delta);
      if (visible) sse(res, "text", { delta: visible });
    });

    const final = await upstream.finalMessage();
    if (final.stop_reason === "refusal")
      throw new HttpError(502, "REFUSED", "Karen refused to answer that one. Try rephrasing.");

    const tail = stripper.finish();
    if (tail) sse(res, "text", { delta: tail });

    const parsed = parseState(stripper.stateText, s.state, s.total);
    if (!parsed.ok) console.warn("[state] could not parse state block; keeping previous state. raw:", JSON.stringify(stripper.stateText));
    s.state = parsed.state;

    // Commit the turn only now that it fully succeeded, so a dropped stream can be retried cleanly.
    s.history = [...messages, { role: "assistant", content: stripper.raw }];
    sse(res, "state", s.state);
    sse(res, "done", { ok: true });
    finished = true;
    res.end();
  } catch (err) {
    finished = true;
    if (res.destroyed || res.writableEnded) return; // client already gone
    const e = describe(err);
    if (e.status >= 500) logError("message", e, err);
    if (streaming) {
      sse(res, "error", { error: e.message, code: e.code });
      res.end();
    } else {
      res.status(e.status).json({ error: e.message, code: e.code });
    }
  } finally {
    if (session) session.busy = false;
  }
});

function transcriptOf(s: Session): string {
  return s.history
    .filter((m) => typeof m.content === "string")
    .map((m) => {
      const text = m.content as string;
      if (m.role === "user") return text === BEGIN_TEXT ? null : `CANDIDATE: ${text}`;
      return `KAREN: ${StateStripper.visible(text)}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

async function makeScorecard(s: Session): Promise<Scorecard> {
  const walkedOut = s.state.patience <= 0;
  const userTurns = s.history.filter((m) => m.role === "user" && m.content !== BEGIN_TEXT).length;
  if (userTurns === 0) {
    return {
      overall: 0,
      verdict: walkedOut ? "Karen left the building" : "Not hired",
      scores: { clarity: 0, relevance: 0, examples: 0, confidence: 0, composure: 0 },
      strengths: ["You showed up, which is technically step one."],
      improvements: ["You didn't answer any questions, so there's nothing to score. Try again and give Karen something to work with."],
      bestAnswer: { question: "-", why: "No answers were given." },
      rewrite: { question: "-", betterAnswer: "Start by answering the very first question, even imperfectly. Practice beats silence." },
      karenQuote: "I've seen more effort from the coffee machine.",
    };
  }

  const prompt = `Transcript of the interview (${userTurns} candidate turn${userTurns === 1 ? "" : "s"}${s.ended && !walkedOut && s.state.questionNumber < s.total && !s.state.done ? ", ended early by the candidate" : ""}):\n\n<transcript>\n${transcriptOf(s)}\n</transcript>`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await client().messages.create({
        model: MODEL(),
        max_tokens: SCORECARD_MAX_TOKENS,
        system: buildCoachPrompt(s.setup, walkedOut),
        messages: [{ role: "user", content: prompt }],
        ...modelOptions("high"),
      });
      if (res.stop_reason === "refusal") throw new HttpError(502, "REFUSED", "The coach declined to write a scorecard.");
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const card = ScorecardSchema.parse(extractJson(text));
      if (walkedOut) card.verdict = "Karen left the building";
      else if (card.verdict === "Karen left the building") card.verdict = "Not hired";
      return card;
    } catch (err) {
      // Only malformed output is worth a retry; auth/network errors are not (the SDK already retried those).
      const malformed = err instanceof z.ZodError || err instanceof SyntaxError || (err instanceof Error && err.message === "no JSON object in reply");
      if (!malformed) throw err;
      console.warn(`[scorecard] malformed JSON on attempt ${attempt + 1}:`, err instanceof Error ? err.message : err);
    }
  }
  throw new HttpError(502, "INTERNAL", "The coach's scorecard came back garbled twice. Try ending the interview again.");
}

app.post("/api/interview/end", async (req, res) => {
  try {
    requireCredentials();
    const { sessionId } = z.object({ sessionId: z.string() }).parse(req.body);
    const s = getSession(sessionId);
    if (s.busy) throw new HttpError(409, "BUSY", "Karen is still talking. Wait a second.");
    if (s.scorecard) return void res.json({ scorecard: s.scorecard, state: s.state });
    s.busy = true;
    s.ended = true;
    try {
      s.scorecard = await makeScorecard(s);
    } finally {
      s.busy = false;
    }
    res.json({ scorecard: s.scorecard, state: s.state });
  } catch (err) {
    const e = describe(err);
    if (e.status >= 500) logError("end", e, err);
    res.status(e.status).json({ error: e.message, code: e.code });
  }
});

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found", code: "NOT_FOUND" }));

app.listen(PORT, () => {
  console.log(`Karen's office is open: http://localhost:${PORT}  (model: ${MODEL()}, key: ${hasCredentials() ? "set" : "MISSING"})`);
});
