import type { KarenState, Scorecard, Setup } from "./types";

export class ApiError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

const DOWN = "Can't reach the Karen server. Is `npm run dev` still running?";

async function request<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(DOWN, "NETWORK");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // The Vite proxy answers with an empty 5xx when the server isn't there.
    if (!data) throw new ApiError(res.status >= 500 ? DOWN : `Server error (${res.status}).`, "NETWORK");
    throw new ApiError(data.error ?? `Server error (${res.status}).`, data.code ?? "INTERNAL");
  }
  return data as T;
}

export const getHealth = () => request<{ ok: boolean; hasKey: boolean; model: string }>("/api/health");

export const startInterview = (setup: Setup) =>
  request<{ sessionId: string; totalQuestions: number; state: KarenState }>("/api/interview/start", setup);

export async function endInterview(sessionId: string): Promise<Scorecard> {
  // "Karen is still talking" can happen for a moment right after aborting a stream.
  for (let attempt = 0; ; attempt++) {
    try {
      return (await request<{ scorecard: Scorecard }>("/api/interview/end", { sessionId })).scorecard;
    } catch (e) {
      if (e instanceof ApiError && e.code === "BUSY" && attempt < 6) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      throw e;
    }
  }
}

export interface StreamHandlers {
  onText: (delta: string) => void;
  onState: (s: KarenState) => void;
}

/** POST + read the Server-Sent Events by hand (EventSource can't POST). */
export async function streamMessage(
  payload: { sessionId: string; action: "begin" | "answer" | "repeat"; text?: string },
  h: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/interview/message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ApiError(DOWN, "NETWORK");
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => null);
    throw new ApiError(data?.error ?? DOWN, data?.code ?? "NETWORK");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let finished = false;

  const dispatch = (block: string) => {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    const json = JSON.parse(data.join("\n"));
    if (event === "text") h.onText(json.delta);
    else if (event === "state") h.onState(json);
    else if (event === "done") finished = true;
    else if (event === "error") throw new ApiError(json.error ?? "Karen's connection dropped.", json.code ?? "INTERNAL");
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let i: number;
      while ((i = buf.indexOf("\n\n")) !== -1) {
        dispatch(buf.slice(0, i));
        buf = buf.slice(i + 2);
      }
    }
  } catch (e) {
    if (signal.aborted || e instanceof ApiError) throw e;
    throw new ApiError("Karen's connection dropped.", "DROPPED");
  }
  if (!finished) throw new ApiError("Karen's connection dropped.", "DROPPED");
}
