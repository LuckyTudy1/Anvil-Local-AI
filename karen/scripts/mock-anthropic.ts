/**
 * Dev/test only. A tiny stand-in for the Anthropic Messages API so the whole
 * app can be exercised without a key or any spend:
 *
 *   MOCK_PORT=9999 npx tsx scripts/mock-anthropic.ts
 *   ANTHROPIC_BASE_URL=http://localhost:9999 ANTHROPIC_API_KEY=mock npm run dev
 *
 * Special candidate answers:
 *   contains "DROP"   -> the stream is cut mid-reply (tests the retry UI)
 *   contains "RUDE"   -> patience tanks (mock asks for -40; server must clamp to -25)
 *   contains "NOSTATE"-> reply has no <state> block
 *   contains "BADJSON"-> first scorecard attempt is malformed (tests retry-once)
 */
import http from "node:http";
import { appendFileSync } from "node:fs";

const PORT = Number(process.env.MOCK_PORT) || 9999;
const LOG = process.env.MOCK_LOG;
const QUESTIONS = [
  "Right. Tell me about yourself, and please keep it under a minute, I have a lunch.",
  "Why do you want this role? Be specific, 'I love people' is not an answer.",
  "Tell me about a time you handled a disagreement with a colleague.",
  "How would you prioritise three urgent tasks that all landed at once?",
  "What's your biggest weakness? And no, 'perfectionism' is banned.",
  "Where do you see yourself in five years? Realistically.",
  "Describe a project you're proud of and exactly what you did.",
  "Do you have any questions for me? Make them good ones.",
];

let badScorecardServed = false;
const droppedOnce = new Set<string>(); // DROP fails the first time per message, so Retry can succeed
const body = (req: http.IncomingMessage) => new Promise<any>((ok) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => ok(JSON.parse(d || "{}"))); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lastUser = (b: any) => { const u = [...b.messages].reverse().find((m: any) => m.role === "user"); return typeof u?.content === "string" ? u.content : JSON.stringify(u?.content); };

function scorecard() {
  return JSON.stringify({
    overall: 64, verdict: "Maybe",
    scores: { clarity: 7, relevance: 6, examples: 5, confidence: 6, composure: 8 },
    strengths: ["Stayed calm under pressure", "Clear structure in the opening answer"],
    improvements: ["Add a concrete metric to your examples", "Tighten rambling answers to about 60 seconds"],
    bestAnswer: { question: "Tell me about yourself", why: "Short, relevant and ended on a hook." },
    rewrite: { question: "What's your biggest weakness?", betterAnswer: "I used to avoid delegating. I now hand off a task each week and check in once; our last release shipped two days early." },
    karenQuote: "Adequate. I've had worse. I've also had coffee that tasted better.",
  });
}

http.createServer(async (req, res) => {
  if (req.method !== "POST" || !req.url?.startsWith("/v1/messages")) { res.writeHead(404).end("{}"); return; }
  const b = await body(req);
  if (LOG) appendFileSync(LOG, JSON.stringify({ model: b.model, max_tokens: b.max_tokens, thinking: b.thinking, output_config: b.output_config, stream: b.stream, nMessages: b.messages?.length, systemHead: String(b.system).slice(0, 60) }) + "\n");

  const isCoach = String(b.system).startsWith("You are an honest");
  const msg = (text: string, stop = "end_turn") => ({ id: "msg_mock", type: "message", role: "assistant", model: b.model, content: [{ type: "text", text }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } });

  if (isCoach) {
    let text = scorecard();
    if (lastUser(b).includes("BADJSON") && !badScorecardServed) { badScorecardServed = true; text = "Here you go! {overall: sixty}"; }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(msg(text)));
    return;
  }

  const user = lastUser(b);
  const turn = b.messages.filter((m: any) => m.role === "user").length; // 1 = begin
  const total = 8;
  let patience = 70 - (turn - 1) * 3, mood = "unimpressed";
  const clip = user.length < 12 && turn > 1;
  if (user.includes("RUDE")) { const rude = b.messages.filter((m: any) => m.role === "user" && String(m.content).includes("RUDE")).length; patience = Math.max(0, 30 - 30 * (rude - 1)); mood = "outraged"; }
  if (turn === 3) mood = "smile";
  const q = Math.min(turn, total);
  const done = turn > total;
  let words = turn === 1 ? `Ugh, you're late. ${QUESTIONS[0]}` : done ? "Fine. We're done here. Don't call us, we'll... actually, do call us. Maybe." : `Mm. ${clip ? "That was short." : "Noted."} ${QUESTIONS[q - 1]}`;
  if (user.includes("repeat")) words = `I literally just said it. ${QUESTIONS[Math.max(0, q - 2)]}`;
  const state = `<state>{"patience": ${patience}, "mood": "${mood}", "questionNumber": ${q}, "done": ${done}}</state>`;
  const full = user.includes("NOSTATE") ? words : `${words}\n${state}`;

  if (!b.stream) { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(msg(full))); return; }

  res.writeHead(200, { "content-type": "text/event-stream" });
  const ev = (t: string, d: any) => res.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);
  ev("message_start", { message: { ...msg("", null as any), content: [] } });
  ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
  const size = 4; // small chunks so "<state>" is split across deltas
  for (let i = 0; i < full.length; i += size) {
    if (user.includes("DROP") && !droppedOnce.has(user) && i > 25) { droppedOnce.add(user); res.destroy(); return; }
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: full.slice(i, i + size) } });
    await sleep(25);
  }
  ev("content_block_stop", { index: 0 });
  ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } });
  ev("message_stop", {});
  res.end();
}).listen(PORT, () => console.log(`mock Anthropic API on http://localhost:${PORT}`));
