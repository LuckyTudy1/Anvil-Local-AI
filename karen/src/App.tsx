import { useState } from "react";
import { ApiError, startInterview } from "./api";
import Setup from "./components/Setup";
import Interview from "./components/Interview";
import Results from "./components/Results";
import { DEFAULT_SETUP, type ChatMsg, type KarenState, type Scorecard, type Setup as SetupData } from "./types";

type Screen =
  | { name: "setup" }
  | { name: "interview"; sessionId: string; setup: SetupData; total: number; state: KarenState }
  | { name: "results"; card: Scorecard; transcript: ChatMsg[]; setup: SetupData };

export default function App() {
  const [form, setForm] = useState<SetupData>(DEFAULT_SETUP);
  const [screen, setScreen] = useState<Screen>({ name: "setup" });
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Starts a fresh session with the given setup. Used by "Start interview" and "Try again". */
  const begin = async (setup: SetupData): Promise<boolean> => {
    setStarting(true);
    setError(null);
    try {
      const r = await startInterview({ ...setup, topic: setup.topic.trim() });
      setScreen({ name: "interview", sessionId: r.sessionId, setup, total: r.totalQuestions, state: r.state });
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't start the interview.");
      return false;
    } finally {
      setStarting(false);
    }
  };

  if (screen.name === "interview") {
    return (
      <Interview
        key={screen.sessionId}
        sessionId={screen.sessionId}
        setup={screen.setup}
        totalQuestions={screen.total}
        initialState={screen.state}
        onFinished={(card, transcript) => setScreen({ name: "results", card, transcript, setup: screen.setup })}
        onQuit={() => setScreen({ name: "setup" })}
      />
    );
  }

  if (screen.name === "results") {
    return (
      <Results
        card={screen.card}
        transcript={screen.transcript}
        retrying={starting}
        retryError={error}
        onRetry={() => void begin(screen.setup)}
        onNew={() => { setError(null); setScreen({ name: "setup" }); }}
      />
    );
  }

  return <Setup value={form} onChange={setForm} onStart={() => void begin(form)} starting={starting} error={error} />;
}
