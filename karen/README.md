# Karen Interviews You

An AI interview simulator with a nightmare interviewer. Karen is impatient, picky and
very hard to impress, but her questions are real, and you get an honest scorecard at the end.

**Flow:** Setup ("Book your interview") → live interview (text or voice) → scorecard.

- Frontend: Vite + React + TypeScript + Tailwind CSS
- Backend: Node + Express (TypeScript, run with `tsx`). **The API key stays on the server.**
- AI: `@anthropic-ai/sdk`, streamed to the browser over Server-Sent Events

> This lives in the `karen/` folder of the repo (the repo root is a different project).
> Everything below is run from inside `karen/`.

## Run it in GitHub (no PowerShell needed): Codespaces

1. **Add your key as a secret first.** On GitHub: your profile picture → **Settings** → **Codespaces** → **New secret**.
   Name: `ANTHROPIC_API_KEY`, value: your key, **Repository access:** this repo (`websitebusiness`).
2. Open <https://codespaces.new/LuckyTudy1/websitebusiness/tree/claude/vibrant-curie-01acxx> and click **Create codespace**
   (or, on the repo page: **Code** → **Codespaces** → **Create codespace on** this branch).
3. Wait for it to install and start (about a minute). A browser tab for the app opens by itself; if not, open the
   **Ports** tab at the bottom and click the link on port **5173** ("Karen (open this)").

If you skipped step 1, the setup screen shows a red "no API key" banner. Either add the secret and **Rebuild** the codespace,
or in the Explorer copy `karen/.env.example` to `karen/.env`, paste your key into it, and run `npm run dev` again in the terminal.
Voice input works there too (allow the mic when Chrome/Edge asks). Stop the codespace when you're done: the free tier is limited.

## Setup (Windows PowerShell)

You need **Node.js 20 or newer**. Check with `node -v`.

```powershell
cd karen
npm install
Copy-Item .env.example .env
notepad .env
```

In Notepad, paste your key after `ANTHROPIC_API_KEY=`, save, and close. Get a key at
<https://console.anthropic.com/> → *API keys*. No quotes, no spaces:

```
ANTHROPIC_API_KEY=sk-ant-...
KAREN_MODEL=claude-sonnet-5-5
```

## Run it

```powershell
npm run dev
```

That one command starts both the API server (port 8787) and the web app. Open
**<http://localhost:5173>**. Stop with `Ctrl+C`.

If the key is missing, you get a boxed message in the terminal **and** a red banner on the
setup screen telling you what to do.

## Using it

- **Karen level** (1–5) scales her chaos. Level 1 is strict but fair; level 5 is full Karen.
  At level 3+ she also gets random flavour moments ("Karen is checking her phone…").
- **Patience meter** starts at 70. Vague, rude or off-topic answers drop it (never more than
  25 per turn). At 0 she storms out and the interview ends early.
- **Repeat that** makes her grumpily repeat the question. **End interview** scores what you've done so far.
- **Voice mode**
  - *Speaking to Karen:* hold the **Hold to talk** button (or hold Space while it's focused). You see your words live;
    release and edit if you like, then Send. Tick "Send automatically when I let go" to skip that step.
    Uses the browser's Web Speech API: **Chrome, Edge and Safari only, not Firefox**. Without it the mic is hidden
    and you get a "voice needs Chrome or Edge" note. Chrome sends the audio to Google's speech service to transcribe it.
  - *Karen speaking:* uses your system's `speechSynthesis`, preferring an English female voice (on Windows,
    "Microsoft Aria / Jenny / Zira" if installed). There is a mute button.
- The scorecard is written by a separate, out-of-character "coach" call, so it is honest rather than funny.

## Changing the model

Edit `KAREN_MODEL` in `.env` and restart. Optional knobs (also in `.env`):

| Variable | Default | Meaning |
|---|---|---|
| `KAREN_MAX_TOKENS` | `400` | Cap per interview turn |
| `KAREN_SCORECARD_MAX_TOKENS` | `1500` | Cap for the scorecard |
| `PORT` | `8787` | API server port (the Vite proxy follows it) |

**Heads-up:** thinking tokens count against `max_tokens`. For `claude-sonnet-5-5` the server turns
thinking off (`thinking: {type: "between_tools"}`) so the 400-token cap goes on Karen's words. Other models
are left on their defaults, so if you switch to one that always thinks and replies come out cut off,
raise `KAREN_MAX_TOKENS`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `npm : File ...npm.ps1 cannot be loaded because running scripts is disabled` | One-off: run `npm.cmd install` / `npm.cmd run dev`. Permanent: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Red banner "Karen has no API key yet" | Make sure the file is named exactly `.env` (not `.env.txt`), contains your key, then restart `npm run dev`. Note: a real `ANTHROPIC_API_KEY` environment variable on your machine takes priority over `.env`. |
| "Anthropic rejected the API key" | The key is wrong, revoked, or has no credit. |
| "Model … was not found" | Check the spelling of `KAREN_MODEL`. |
| Port already in use | `$env:PORT=8790; npm run dev`. To see what holds 8787: `Get-NetTCPConnection -LocalPort 8787`. |
| "Karen's connection dropped" | Network blip mid-reply. Press **Retry**: the half-finished reply is discarded and regenerated. |
| Mic does nothing | Allow microphone access in the address bar. Check you're in Chrome/Edge. |
| Karen is silent | Check the **Voice on** toggle and the speaker button, and that Windows has an English voice installed (Settings → Time & language → Speech). |

## Trying it without spending money

`scripts/mock-anthropic.ts` is a tiny fake of the Anthropic API for development. Use two terminals:

```powershell
# terminal 1
npx tsx scripts/mock-anthropic.ts
```

```powershell
# terminal 2
$env:ANTHROPIC_BASE_URL = "http://localhost:9999"
$env:ANTHROPIC_API_KEY = "mock"
npm run dev
```

(Close that terminal afterwards, or run `Remove-Item Env:ANTHROPIC_BASE_URL, Env:ANTHROPIC_API_KEY`, so the settings don't linger.)
In the mock, answers containing `DROP` cut the stream once, `RUDE` tanks patience, `NOSTATE` omits the state block.

## Other commands

```powershell
npm test          # unit tests: <state> stripping/parsing, guard rails, scorecard schema
npm run typecheck
npm run build     # type-check + production build of the frontend into dist/
```

## How it works

- `POST /api/interview/start` takes the setup and returns `{ sessionId }`. Sessions live in server memory
  (restarting the server ends all interviews).
- `POST /api/interview/message` streams Karen's reply as SSE: `text` events, then one `state` event, then `done`
  (or `error`). The full history is re-sent to the API each turn because the API is stateless.
- Karen ends every reply with a hidden `<state>{"patience":…,"mood":…,"questionNumber":…,"done":…}</state>`.
  The server strips it from the stream (it buffers anything that could be the start of the tag, so it never
  flashes on screen), parses it, and sends it as its own event. If it fails to parse, the previous state is kept.
  The server also enforces the rules the prompt only asks for: patience stays 0–100, drops at most 25 a turn,
  and 0 means she leaves.
- A turn is only saved to the history once it fully succeeds, so retrying after a dropped connection is clean.
- `POST /api/interview/end` makes a non-streaming "coach" call, validates the JSON with zod, and retries once
  if it's malformed.

Karen is a fictional character. What you type, plus your setup details, is sent to Anthropic's API to generate her replies.
