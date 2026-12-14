export type Mood = "neutral" | "unimpressed" | "outraged" | "smile";

export interface KarenState {
  patience: number;
  mood: Mood;
  questionNumber: number;
  done: boolean;
}

export const INTERVIEW_TYPES = ["Job interview", "School or uni", "Internship", "Promotion", "Custom"] as const;
export type InterviewType = (typeof INTERVIEW_TYPES)[number];

export interface Setup {
  topic: string;
  type: InterviewType;
  name: string;
  context: string;
  level: number;
  length: "quick" | "standard" | "long";
  mode: "text" | "voice";
}

export const DEFAULT_SETUP: Setup = {
  topic: "", type: "Job interview", name: "", context: "", level: 3, length: "standard", mode: "text",
};

export const LENGTH_LABEL = { quick: "Quick (5 questions)", standard: "Standard (8)", long: "Long (12)" } as const;

export const LEVELS: { name: string; blurb: string }[] = [
  { name: "Mildly disappointed", blurb: "Strict but mostly fair." },
  { name: "Checking her watch", blurb: "Impatient, dry, still reasonable." },
  { name: "Wants the manager", blurb: "Interrupts, nitpicks, passive-aggressive." },
  { name: "Leaving a review", blurb: "Takes it personally. Invents complaints." },
  { name: "Full Karen", blurb: "Theatrical chaos. Threatens to review YOU." },
];

export interface Scorecard {
  overall: number;
  verdict: "Hired" | "Maybe" | "Not hired" | "Karen left the building";
  scores: { clarity: number; relevance: number; examples: number; confidence: number; composure: number };
  strengths: string[];
  improvements: string[];
  bestAnswer: { question: string; why: string };
  rewrite: { question: string; betterAnswer: string };
  karenQuote: string;
}

export interface ChatMsg {
  id: number;
  role: "karen" | "user" | "event";
  text: string;
}
