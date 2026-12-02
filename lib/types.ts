// Types shared by the server and the browser.

export type Part = "p11" | "p12" | "p2" | "p3";
export type Mode = "full" | Part;

export const PART_NAMES: Record<Part, string> = { p11: "Part 1.1", p12: "Part 1.2", p2: "Part 2", p3: "Part 3" };
export const MODE_NAMES: Record<Mode, string> = { full: "To‘liq test", ...PART_NAMES };

export interface Picture {
  caption: string;
  search?: string;
  emoji?: string;
  img?: string | null;
}

export interface Bank {
  p11: string[];
  p12: { a: Picture; b: Picture; questions: string[] }[];
  p2: (Picture & { questions: string[] })[];
  p3: { topic: string; for: string[]; against: string[] }[];
}

export interface ExamItem {
  idx: number;
  part: Part;
  n: number; // 1-based number inside the part
  label: string;
  question: string;
  questions?: string[]; // Part 2: the three questions
  pictures?: string[]; // captions of pictures shown
  for?: string[]; // Part 3
  against?: string[];
  prep: number;
  speak: number;
  audioUrl?: string | null;
  audioType?: string;
  audioBytes?: number;
  durationSec?: number;
}

/* ---------- AI assessment (filled in later, when an AI provider is connected) ---------- */
export type CriterionKey = "task" | "fluency" | "lexis" | "grammar" | "pronunciation";

export interface AnswerAssessment {
  idx: number;
  transcript?: string;
  scores: Partial<Record<CriterionKey, number>>; // 0–5 each
  points: number;
  max: number;
  level?: string;
  comment?: string;
  strengths?: string[];
  improvements?: string[];
  errors?: { wrong: string; correct: string; why?: string }[];
  betterAnswer?: string;
  vocabulary?: string[];
}

export interface ExamAssessment {
  provider: string;
  model?: string;
  total: number;
  max: number;
  scaled75: number;
  level: string;
  answers: AnswerAssessment[];
  summary?: { text: string; strengths?: string[]; weaknesses?: string[]; plan?: string[] };
  isMock?: boolean;
}

export type ExamStatus = "recording" | "submitted" | "error";
export type StepStatus = "off" | "pending" | "done" | "error" | "not_linked";

export interface Exam {
  id: string;
  userId: string;
  userName: string;
  candidate: string;
  mode: Mode;
  status: ExamStatus;
  createdAt: string;
  submittedAt?: string;
  items: ExamItem[];
  ai: { status: StepStatus; provider?: string; error?: string };
  assessment?: ExamAssessment | null;
  telegram: { status: StepStatus; sentAt?: string; error?: string; admin?: StepStatus };
}

export interface ExamSummary {
  id: string;
  userId: string;
  userName: string;
  candidate: string;
  mode: Mode;
  status: ExamStatus;
  createdAt: string;
  answers: number;
  total?: number | null;
  max?: number | null;
  level?: string | null;
  telegram: StepStatus;
}

export interface TelegramLinkState {
  enabled: boolean;
  linked: boolean;
  chatName?: string;
  botUsername?: string;
  deepLink?: string;
}
