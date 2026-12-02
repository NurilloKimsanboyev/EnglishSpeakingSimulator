// ============================================================================
//  AI SCORING SLOT
//  The exam, storage and Telegram delivery already work without AI.
//  To connect a provider later:
//    1. implement AiProvider in lib/ai/providers/<name>.ts (see gemini.ts),
//    2. register it in PROVIDERS below,
//    3. set AI_PROVIDER=<name> (and its API key) in the environment.
//  Results then appear automatically on the result page and in Telegram.
// ============================================================================
import "server-only";
import type { AnswerAssessment, Exam, ExamAssessment, ExamItem } from "../types";
import { cefr, clampScore, maxPoints, pointsFromScores, TOTAL_MAX } from "./rubric";
import { mockProvider } from "./providers/mock";
import { geminiProvider } from "./providers/gemini";

export interface AiInputAnswer {
  item: ExamItem;
  /** Loads the answer's audio bytes (MP3 normally). */
  audio: () => Promise<{ bytes: Uint8Array; contentType: string } | null>;
}

/** What a provider returns: raw per-answer scores and feedback; points are computed here. */
export interface AiRawResult {
  model?: string;
  answers: (Omit<AnswerAssessment, "points" | "max"> & { idx: number })[];
  summary?: ExamAssessment["summary"];
}

export interface AiProvider {
  name: string;
  /** Short reason when it cannot run (missing key, …); null when ready. */
  notReady(): string | null;
  assess(exam: Exam, answers: AiInputAnswer[]): Promise<AiRawResult>;
}

const PROVIDERS: Record<string, AiProvider> = {
  mock: mockProvider, // test data only — shows how results will look
  gemini: geminiProvider, // reserved, not connected yet
};

export function aiProvider(name: string): AiProvider | null {
  return name === "none" || !name ? null : (PROVIDERS[name] ?? null);
}

/** Turns a provider's raw result into the final 75-point assessment. */
export function finalize(exam: Exam, providerName: string, raw: AiRawResult, isMock = false): ExamAssessment {
  const byIdx = new Map(raw.answers.map((a) => [a.idx, a]));
  const answers: AnswerAssessment[] = exam.items.map((item) => {
    const max = maxPoints(item.part, item.n);
    const a = byIdx.get(item.idx);
    if (!a || !item.audioUrl) return { idx: item.idx, scores: {}, points: 0, max, comment: "Javob yo‘q yoki baholanmadi." };
    const scores = Object.fromEntries(Object.entries(a.scores ?? {}).map(([k, v]) => [k, clampScore(v)]));
    return { ...a, scores, points: pointsFromScores(scores, max), max };
  });
  const total = Math.round(answers.reduce((s, a) => s + a.points, 0) * 10) / 10;
  const max = answers.reduce((s, a) => s + a.max, 0);
  return {
    provider: providerName,
    model: raw.model,
    total,
    max,
    scaled75: max ? Math.round(((total * TOTAL_MAX) / max) * 10) / 10 : 0,
    level: cefr(total, max),
    answers,
    summary: raw.summary,
    isMock,
  };
}
